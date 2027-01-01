"""Storage helpers: versioned stores and per-entry runtime data."""
from __future__ import annotations

import asyncio
import copy
import logging
from collections.abc import Awaitable, Callable
from dataclasses import dataclass, field, replace
from pathlib import Path
from typing import Any

from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant
from homeassistant.helpers.storage import Store

from .build_identity import UNKNOWN_BUILD, BuildIdentity
from .const import (
    DOMAIN,
    OPTIMIZE_PENDING,
    STORAGE_CONFIG_KEY,
    STORAGE_KEY,
    STORAGE_MINOR_VERSION,
    STORAGE_VERSION,
    STORAGE_VIRTUAL_LIGHTS_KEY,
    VERSION,
)
from .coordinate_canonicalization import (
    canonicalize_config_geometry,
    canonicalize_layout_geometry,
)
from .core.geometry_object_diagnostic import (
    GeometryObjectDiagnostic,
    geometry_diagnostic,
)
from .core.plan_format import (
    CONFIG_MIGRATION_BACKUP,
    CONFIG_MIGRATION_PASSPORT,
    CONFIG_MIGRATION_VERSION,
    ObsoletePlanFormat,
    decode_pair,
    has_current_coordinates,
    migration_version,
    require_supported_plan_format,
)

_LOGGER = logging.getLogger(__name__)
_BG_MODES = frozenset({"static", "daynight"})


def migrate_config_background_mode(old_data: dict[str, Any]) -> dict[str, Any]:
    """Materialize the legacy implicit background mode without changing its view.

    Only the config-store document has a top-level ``config`` object. Layout
    and virtual-light stores pass through this helper unchanged even though
    they share the same Store subclass and minor version.
    """
    config = old_data.get("config")
    if not isinstance(config, dict):
        return old_data
    settings = config.get("settings")
    mode = settings.get("bg_mode") if isinstance(settings, dict) else None
    if mode in _BG_MODES:
        return old_data

    data = copy.deepcopy(old_data)
    migrated_config = data["config"]
    migrated_settings = migrated_config.get("settings")
    if not isinstance(migrated_settings, dict):
        migrated_settings = {}
        migrated_config["settings"] = migrated_settings
    migrated_settings["bg_mode"] = "static"
    return data


class _ReadOnlyStoredPayload(Exception):
    """Read an old envelope without letting Store save a new one on load."""

    def __init__(self, data: dict[str, Any]) -> None:
        super().__init__()
        self.data = data


class HouseplanStore(Store):
    """Store with revisioned writes and a read-only legacy envelope path."""

    # Runtime-only fence for optional, lock-free derivative reads. It is
    # deliberately independent of the persisted rev (restores can reuse it).
    content_epoch = 0
    coordinate_read_only = False

    async def async_load(self) -> Any:
        try:
            return await super().async_load()
        except _ReadOnlyStoredPayload as original:
            return original.data

    async def async_save(self, data: Any) -> None:
        if self.coordinate_read_only:
            raise OSError("House Plan coordinate recovery is required before writing")
        self.content_epoch += 1
        try:
            await super().async_save(data)
        finally:
            self.content_epoch += 1

    async def async_remove(self) -> None:
        self.content_epoch += 1
        try:
            await super().async_remove()
        finally:
            self.content_epoch += 1

    async def _async_migrate_func(
        self,
        old_major_version: int,
        old_minor_version: int,
        old_data: dict[str, Any],
    ) -> dict[str, Any]:
        if old_major_version == STORAGE_VERSION and self.key in {STORAGE_CONFIG_KEY, STORAGE_KEY}:
            # HA saves the return value of its migration callback. Keep
            # both original envelopes until the pair has been admitted.
            raise _ReadOnlyStoredPayload(old_data)
        if old_major_version == 1 and old_minor_version < 2:
            return migrate_config_background_mode(old_data)
        return old_data


@dataclass
class HouseplanData:
    """Runtime data of the single config entry (entry.runtime_data)."""

    store: HouseplanStore
    config_store: HouseplanStore
    virtual_light_store: HouseplanStore
    hass: HomeAssistant | None = None
    virtual_lights: Any | None = None
    coordinate_recovery: str | None = None
    # One lock for every load→modify→save cycle of both stores: prevents
    # lost updates from concurrent WS calls and makes the rev check atomic.
    write_lock: asyncio.Lock = field(default_factory=asyncio.Lock)
    # A separate, narrower lock for the check-quota→write-file pair of an
    # upload. Without it N parallel uploads all measure the store BEFORE any
    # of them writes, and all pass a quota only one of them fits under
    # (HP-1490-02). Separate from write_lock so a slow directory scan does not
    # stall config/layout commits.
    upload_lock: asyncio.Lock = field(default_factory=asyncio.Lock)
    # Collect files nothing references any more. Set during setup, which also
    # runs it once and schedules it daily. Exposed so it can be invoked
    # directly — a test that fakes a 24 h jump proves the timer fires, not that
    # the work happens, and those are different claims.
    sweep: Callable[[], Awaitable[None]] | None = None
    # Stable HA instance id used only through a one-way export fingerprint.
    instance_id: str = ""
    # Parsed import candidates are short-lived, user-bound and memory-only.
    # dict keeps insertion order, which lets the preview service evict oldest.
    import_previews: dict[str, dict[str, Any]] = field(default_factory=dict)
    # #43/#942: sanitized bytes plus a private TTL read-scope for ACL rechecks.
    # The scope is never part of the attachment, transport or logs. Raw config/layout is
    # never retained here; the write lock below is used to take one coherent
    # deep copy and the privacy projection immediately replaces it.
    support_previews: dict[str, dict[str, Any]] = field(default_factory=dict)
    # #330 §4.2: junction-limit violation counts of the STORED document,
    # keyed by its rev — (rev, {space_id: {rule: count}}). One slot,
    # memory-only, invalidated by a rev mismatch; the previous document is
    # not re-judged on every write. Counts only — documents are never held.
    junction_baseline: tuple[int, dict[str, dict[str, int]]] | None = None
    # #1096: rev of the stored document that an ordinary config/set of this
    # runtime validated through the full CONFIG_SCHEMA of this version. The
    # next ordinary write at that rev may validate only what it touched. Any
    # other writer bumps the rev and retires the stamp; a restart starts
    # without one. Memory-only, never serialised.
    schema_clean_rev: int | None = None
    # Runtime-only #485 authority; never serialized by HouseplanStore.
    radar_coordinator: Any | None = None
    # #912: volatile MQTT jobs own a separate entry-scoped durable map Store.
    zigbee_coordinator: Any | None = None
    # #1029: independent volatile passive own-radio values, never a Store.
    zigbee_lqi: Any | None = None
    # #936: private ZIP sessions; no archive bytes or tokens enter config/export.
    backup_service: Any | None = None
    backup_root: str = ""
    # Independent plan-only transfer pool; no Zigbee/full-backup lifecycle.
    house_resources: Any | None = None
    # #1073: bounded connection-owned marker history; never part of config/export.
    marker_history: Any | None = None
    marker_history_owner: Any | None = None
    # #836: frontend fingerprint and dev label, read once at entry setup.
    build_identity: BuildIdentity = UNKNOWN_BUILD
    # Render-only Store. Created lazily by the authenticated preview adapter.
    startup_floor_previews: Any | None = None

    @property
    def integration_version(self) -> str:
        """Supply portable metadata without a core dependency on this HA adapter."""
        return VERSION


HouseplanConfigEntry = ConfigEntry[HouseplanData]


def create_data(hass: HomeAssistant) -> HouseplanData:
    """Create the stores for a config entry."""
    data = HouseplanData(
        hass=hass,
        store=HouseplanStore(hass, STORAGE_VERSION, STORAGE_KEY, minor_version=STORAGE_MINOR_VERSION),
        config_store=HouseplanStore(
            hass, STORAGE_VERSION, STORAGE_CONFIG_KEY, minor_version=STORAGE_MINOR_VERSION
        ),
        virtual_light_store=HouseplanStore(
            hass,
            STORAGE_VERSION,
            STORAGE_VIRTUAL_LIGHTS_KEY,
            minor_version=STORAGE_MINOR_VERSION,
        ),
    )
    from .virtual_lights import VirtualLightController

    data.virtual_lights = VirtualLightController(hass, data.virtual_light_store)
    return data


def get_data(hass: HomeAssistant) -> HouseplanData | None:
    """Runtime data of the loaded entry, or None when not set up."""
    entries = hass.config_entries.async_loaded_entries(DOMAIN)
    return entries[0].runtime_data if entries else None


def get_entry(hass: HomeAssistant) -> ConfigEntry | None:
    """The loaded config entry, or None."""
    entries = hass.config_entries.async_loaded_entries(DOMAIN)
    return entries[0] if entries else None


OPTIMIZE_BACKUP = "optimize_backup"
LAYOUT_STORE_CORE_KEYS = frozenset({"layout", "rev"})


def layout_store_payload(
    stored: dict[str, Any],
    layout: dict[str, Any],
    rev: int,
    *,
    metadata: dict[str, Any] | None = None,
    remove: tuple[str, ...] = (),
    replace_metadata: bool = False,
    preserve_exact: bool = False,
) -> dict[str, Any]:
    """Build one layout-store write without silently dropping metadata.

    Layout used to be saved by several independent dict comprehensions.  Every
    new metadata key therefore had to be added to every caller or was lost on
    the next drag.  All writers now express only the metadata they intentionally
    add/remove and this helper preserves the rest.
    """
    excluded = {*LAYOUT_STORE_CORE_KEYS, *remove}
    out = {} if replace_metadata else {
        key: value for key, value in stored.items() if key not in excluded
    }
    if metadata:
        out.update(metadata)
    out["layout"] = copy.deepcopy(layout) if preserve_exact else canonicalize_layout_geometry(layout)
    out["rev"] = rev
    return out


async def async_save_layout_state(
    runtime: HouseplanData,
    stored: dict[str, Any],
    layout: dict[str, Any],
    rev: int,
    *,
    metadata: dict[str, Any] | None = None,
    remove: tuple[str, ...] = (),
    replace_metadata: bool = False,
    preserve_exact: bool = False,
) -> dict[str, Any]:
    """Persist layout and return the exact store document written."""
    payload = layout_store_payload(
        stored,
        layout,
        rev,
        metadata=metadata,
        remove=remove,
        replace_metadata=replace_metadata,
        preserve_exact=preserve_exact,
    )
    await runtime.store.async_save(payload)
    return payload


async def async_save_config_state(
    runtime: HouseplanData,
    config: dict[str, Any],
    rev: int,
    *,
    previous_rev: int | None = None,
    observe_history: bool = True,
    previous: dict[str, Any] | None = None,
    canonical: bool = False,
    graph_pair: bool = False,
    authorize=None,
) -> dict[str, Any]:
    """Persist configuration and reconcile dependent operational state.

    Callers already hold ``runtime.write_lock``.  Reading the previous
    revision here keeps less common writers (import recovery and undo) on the
    same path as ordinary editor saves without duplicating lifecycle rules.

    `previous` (#1096): the store payload the caller already loaded under the
    same lock, so it is not read from disk a second time. `canonical=True`:
    the caller's `config` is already the output of `canonicalize_config_geometry`
    (CONFIG_SCHEMA ran on it); it is stored as is instead of being copied and
    canonicalised again — a no-op by construction.
    """
    if previous is None:
        previous = await runtime.config_store.async_load() or {}
    if previous_rev is None:
        try:
            previous_rev = int(previous.get("rev", 0))
        except (TypeError, ValueError):
            previous_rev = 0

    needs_graph_pair = (bool((previous.get("config") or {}).get("spaces"))
                        and config.get("model_version") == 11
                        and int((previous.get("config") or {}).get("model_version", 0) or 0) < 11)
    hass = getattr(runtime, "hass", None)
    if not graph_pair and (not canonical or needs_graph_pair) and hass is not None:
        from .graph_write import normalize_graph_config, prepare_graph_candidate
        from .websocket_api import _commit_pair, _layout_metadata

        if canonical:
            prepared = config
        elif config.get("model_version") == 11:
            prepared = await hass.async_add_executor_job(normalize_graph_config, config)
        else:
            prepared = await hass.async_add_executor_job(prepare_graph_candidate, config, previous.get("config"))
        if needs_graph_pair:
            layout_data = await runtime.store.async_load() or {}
            metadata = _layout_metadata(layout_data)
            target = {"kind": "graph_migration", "config": prepared, "layout": layout_data.get("layout", {}), "config_rev": rev, "layout_rev": int(layout_data.get("rev", 0)), "final_metadata": metadata}
            rollback = {"kind": "graph_migration_rollback", "config": previous.get("config", {}), "layout": layout_data.get("layout", {}), "config_rev": previous_rev, "layout_rev": int(layout_data.get("rev", 0)), "final_metadata": copy.deepcopy(metadata)}
            await _commit_pair(runtime, target, rollback, authorize=authorize)
            written = await runtime.config_store.async_load()
            if written is None:
                raise OSError("House Plan: missing graph migration result")
            return written
        config = prepared

    if canonical or graph_pair:
        # The ordinary write path hands over the output of CONFIG_SCHEMA, which
        # ran `canonicalize_config_geometry` itself (#1096); the coordinate
        # write-barrier guard pins the two validated ordinary/node callers.
        canonical_config = config
    else:
        canonical_config = canonicalize_config_geometry(config)
    payload = {**previous, "config": canonical_config, "rev": rev}
    # #1096: whatever this writer stores was not validated whole by the
    # ordinary/node path of this runtime; the next write validates the whole
    # document again. Those validated writers re-stamp after durable success.
    runtime.schema_clean_rev = None

    async def save_config() -> None:
        if authorize is not None:
            authorize()
        await runtime.config_store.async_save(payload)

    zigbee = getattr(runtime, "zigbee_coordinator", None)
    if zigbee is not None:
        await zigbee.async_save_config(canonical_config, save_config)
    else:
        await save_config()

    if observe_history and (history := getattr(runtime, "marker_history", None)) is not None:
        history.observe_identity({}, canonical_config)

    lqi = getattr(runtime, "zigbee_lqi", None)
    if lqi is not None:
        await lqi.async_config_saved(canonical_config)

    # The config is already durable at this point.  Reconciliation remains a
    # separate Store write; an interrupted pair is detected from config_rev on
    # the next read and fails safe to the compatibility default (all on).
    from .virtual_lights import async_reconcile_virtual_lights

    try:
        controller = getattr(runtime, "virtual_lights", None)
        if controller is not None:
            await controller.async_flush()
        await async_reconcile_virtual_lights(
            runtime.virtual_light_store,
            canonical_config,
            rev,
            previous_config_rev=previous_rev,
        )
        if controller is not None:
            controller.reset()
    except Exception:  # noqa: BLE001 - config commit already stands
        _LOGGER.exception("House Plan: virtual-light state reconciliation failed")
    return payload


@dataclass(frozen=True)
class ResolvedStorePair:
    """One coherent config/layout read, optionally after pending recovery."""

    config_data: dict[str, Any]
    layout_data: dict[str, Any]
    recovered_kind: str | None = None
    coordinate_failure: str | None = None
    coordinate_diagnostic: GeometryObjectDiagnostic | None = None


def _pending_target(
    layout_data: dict[str, Any],
) -> dict[str, Any] | None:
    """Return a structurally usable paired-write intent, if one is present."""
    pending = layout_data.get(OPTIMIZE_PENDING)
    if not isinstance(pending, dict):
        return None
    if not isinstance(pending.get("config"), dict):
        return None
    if not isinstance(pending.get("layout"), dict):
        return None
    return pending


async def async_converge_store_pair(
    runtime: HouseplanData,
    pending: dict[str, Any],
    *,
    config_data: dict[str, Any] | None = None,
    layout_data: dict[str, Any] | None = None,
) -> ResolvedStorePair:
    """Converge legacy pairs, or one fenced ZIP files/cache/config/layout unit."""
    house = pending.get("house_files")
    if house is not None:
        if (pending.get("kind") not in {"house_import", "house_import_rollback"}
                or not isinstance(house, dict) or set(house) != {"action", "descriptor"}
                or house["action"] != ("rollback" if pending["kind"].endswith("_rollback") else "publish")
                or "archive" in pending):
            raise ValueError("invalid house intent")
        from .command_adapter import house_resources

        resources = house_resources(runtime)
        async with resources.transaction():
            await resources.recover(house["descriptor"], house["action"])
            result = await _async_converge_pair_documents(runtime, pending,
                config_data=config_data, layout_data=layout_data)
        return result
    archive = pending.get("archive")
    if archive is None:
        return await _async_converge_pair_documents(
            runtime, pending, config_data=config_data, layout_data=layout_data,
        )
    if not isinstance(archive, dict) or archive.get("action") not in {"publish", "rollback", "cache"}:
        raise ValueError("invalid backup intent")
    coordinator = runtime.zigbee_coordinator
    if coordinator is None or not runtime.backup_root:
        raise ValueError("backup recovery unavailable")
    from .backup_files import check_files, durable_file_job, rollback_files

    async def converge_archive() -> ResolvedStorePair:
        if archive["action"] in {"publish", "rollback"}:
            if archive["action"] == "publish":
                await durable_file_job(coordinator.hass,
                    lambda: check_files(Path(runtime.backup_root), archive, publish=True)
                )
            else:
                await durable_file_job(coordinator.hass, rollback_files, Path(runtime.backup_root), archive)
        await coordinator.async_backup_cache(pending["config"], archive["snapshot"])
        resolved = await _async_converge_pair_documents(
            runtime, pending, config_data=config_data, layout_data=layout_data,
        )
        coordinator.finish_backup_transaction()
        return resolved

    if coordinator.backup_owned():
        # The new writer already owns write -> upload -> lifecycle, before
        # persisting intent. Recovery enters the same order here.
        return await converge_archive()
    async with runtime.upload_lock:
        async with coordinator.backup_transaction():
            return await converge_archive()


def exact_pair_write(pending: dict[str, Any]) -> bool:
    """Only graph-preserving transfers and verified storage migrations."""
    if pending.get("kind") in {"scale_migration", "scale_migration_rollback"}:
        return "scale_source" in pending
    if pending.get("kind") in {"lighting_migration", "lighting_migration_rollback"}:
        return "lighting_source" in pending
    if pending.get("kind") in {"finish_appearance_migration", "finish_appearance_migration_rollback"}:
        return "finish_appearance_source" in pending
    return pending.get("kind") in {"house_import", "house_import_rollback"} and "house_files" in pending


async def _async_converge_pair_documents(
    runtime: HouseplanData,
    pending: dict[str, Any],
    *,
    config_data: dict[str, Any] | None = None,
    layout_data: dict[str, Any] | None = None,
) -> ResolvedStorePair:
    """Converge both stores on one durable paired-write intent.

    Callers hold ``runtime.write_lock``.  Store may raise after bytes reached
    disk, so each failed half is reloaded and compared with the exact payload
    before the exception is allowed to escape.
    """
    if config_data is None:
        config_data = await runtime.config_store.async_load() or {}
    if layout_data is None:
        layout_data = await runtime.store.async_load() or {}

    exact = exact_pair_write(pending)
    target_config = (copy.deepcopy(pending["config"]) if exact or str(pending.get("kind", "")).endswith("_rollback")
                     else canonicalize_config_geometry(pending["config"]))
    target_layout = copy.deepcopy(pending["layout"]) if exact else canonicalize_layout_geometry(pending["layout"])
    config_rev = int(config_data.get("rev", 0))
    layout_rev = int(layout_data.get("rev", 0))
    target_config_rev = int(pending.get(
        "config_rev", config_rev + (config_data.get("config") != target_config)
    ))
    target_layout_rev = int(pending.get(
        "layout_rev", layout_rev + (layout_data.get("layout", {}) != target_layout)
    ))

    exact_metadata = pending.get("final_metadata")
    replace_metadata = isinstance(exact_metadata, dict)
    config_needs_write = (
        config_data.get("config") != target_config
        or (
            config_rev != target_config_rev
            if replace_metadata
            else config_rev < target_config_rev
        )
    )
    if config_needs_write:
        previous_config_rev = config_rev
        config_rev = (
            target_config_rev
            if replace_metadata
            else max(config_rev, target_config_rev)
        )
        expected_config = {**config_data, "config": target_config, "rev": config_rev}
        try:
            config_data = await async_save_config_state(
                runtime,
                target_config,
                config_rev,
                previous_rev=previous_config_rev,
                observe_history=False,
                graph_pair=True,
                canonical=exact,
            )
        except Exception:
            # A Store write is allowed to fail after its atomic replacement.
            # Exact reload distinguishes that case from a half that never
            # reached disk; no inference is made from the exception itself.
            config_data = await runtime.config_store.async_load() or {}
            if config_data != expected_config:
                raise

    layout_rev = (
        target_layout_rev
        if replace_metadata
        else max(layout_rev, target_layout_rev)
    )
    metadata = dict(exact_metadata) if isinstance(exact_metadata, dict) else None
    if (
        not replace_metadata
        and not pending.get("clear_backup")
        and OPTIMIZE_BACKUP in layout_data
    ):
        metadata = {OPTIMIZE_BACKUP: layout_data[OPTIMIZE_BACKUP]}
    remove_metadata = [OPTIMIZE_PENDING, OPTIMIZE_BACKUP]
    if pending.get("clear_backup"):
        # A recovered whole-plan undo replaces the complete layout; a nested
        # repair snapshot from that replaced layout must not survive it.
        remove_metadata.append("repair_backup")
    expected_layout = layout_store_payload(
        layout_data,
        target_layout,
        layout_rev,
        metadata=metadata,
        remove=tuple(remove_metadata),
        replace_metadata=replace_metadata,
        preserve_exact=exact,
    )
    try:
        layout_data = await async_save_layout_state(
            runtime,
            layout_data,
            target_layout,
            layout_rev,
            metadata=metadata,
            remove=tuple(remove_metadata),
            replace_metadata=replace_metadata,
            preserve_exact=exact,
        )
    except Exception:
        layout_data = await runtime.store.async_load() or {}
        if layout_data != expected_layout:
            raise

    # Return fresh durable documents.  A following writer must never continue
    # with pre-recovery revisions or a pre-recovery layout snapshot.
    config_data = await runtime.config_store.async_load() or {}
    layout_data = await runtime.store.async_load() or {}
    if pending.get("kind") in {"scale_migration", "scale_migration_rollback"} and (
        config_data.get("config") != target_config or config_data.get("rev") != target_config_rev
        or layout_data != expected_layout
    ):
        raise OSError("House Plan: coordinate migration readback mismatch")
    history = getattr(runtime, "marker_history", None)
    if history is not None and not str(pending.get("kind", "")).endswith("_rollback"):
        history.observe_identity({}, config_data.get("config") or {},
                                 exclude_session=getattr(runtime, "marker_history_owner", None))
    return ResolvedStorePair(
        config_data=config_data,
        layout_data=layout_data,
        recovered_kind=str(pending.get("kind") or "plan optimization"),
    )


async def _async_convert_pair(hass: HomeAssistant, config: dict[str, Any],
                              layout: dict[str, Any]) -> tuple[dict, dict]:
    """The whole route to a current pair, proven in memory."""
    from .core.pair_admission import admit_pair

    try:
        return await hass.async_add_executor_job(admit_pair, config, layout)
    except ValueError as err:
        _LOGGER.warning("House Plan: plan upgrade refused; original plan retained (%s): %r",
                        getattr(err, "code", type(err).__name__), str(err)[:512])
        raise


async def async_migrate_scale(runtime: HouseplanData, pair: ResolvedStorePair) -> ResolvedStorePair:
    """Setup only, under write_lock, after recovery and the older decoders."""
    from .core.command_ports import PairCommitFailure
    from .import_export import ImportFailure
    from .plan_graph_source import PREVIOUS_BACKUP_KEY, logical_source, save_source
    from .websocket_api import _commit_pair

    hass = runtime.hass
    cd, ld = pair.config_data, pair.layout_data
    config, layout = cd.get("config") or {}, ld.get("layout") or {}
    if hass is None or pair.coordinate_failure:
        return pair
    if has_current_coordinates(config):
        if not config.get("spaces"):
            return pair
        # Stored centimetre plans still need genuine graphs. Use the same
        # projection proof as coordinate conversion without applying defaults.
        from .core.graph_write import normalize_graph_config

        try:
            await hass.async_add_executor_job(normalize_graph_config, config)
        except (ValueError, KeyError, TypeError, ArithmeticError, AttributeError, IndexError) as err:
            return replace(pair, coordinate_failure="source_invalid", coordinate_diagnostic=geometry_diagnostic(err))
        return pair
    try:
        converted, positions = await _async_convert_pair(hass, config, layout)
    except ValueError as err:
        return replace(pair, coordinate_failure="source_invalid", coordinate_diagnostic=geometry_diagnostic(err))
    # A previous graph or scalar migration snapshot is NOT this migration's
    # before-image. Keep an independent verified, content-addressed source.
    try:
        source = await hass.async_add_executor_job(logical_source, cd, ld)
        if "scale_migration_backup" in ld:
            source["passports"][PREVIOUS_BACKUP_KEY] = ld["scale_migration_backup"]
        reference = await save_source(hass, source)
    except (ValueError, OSError) as err:
        _LOGGER.warning("House Plan: coordinate snapshot unavailable; original plan retained (%s)",
                        getattr(err, "code", type(err).__name__))
        return replace(pair, coordinate_failure="snapshot_unavailable")

    previous = {key: value for key, value in ld.items() if key not in LAYOUT_STORE_CORE_KEYS}
    cr, lr = int(cd.get("rev", 0)), int(ld.get("rev", 0))
    # Both revisions fence old clients, even if an empty layout has no
    # coordinates to convert. The previous Undo is no longer current.
    target = {"kind": "scale_migration", "config": converted, "layout": positions,
              "scale_source": reference, "config_rev": cr + 1, "layout_rev": lr + 1,
              "final_metadata": {**previous, "scale_migration_backup": reference}}
    rollback = {"kind": "scale_migration_rollback", "config": config, "layout": layout,
                "scale_source": reference, "config_rev": cr, "layout_rev": lr,
                "final_metadata": previous}
    try:
        await _commit_pair(runtime, target, rollback)
    except PairCommitFailure as err:
        if err.recovery_pending:
            raise
        _LOGGER.warning("House Plan: coordinate migration failed; both stores restored")
        return replace(pair, coordinate_failure="rolled_back")
    except ImportFailure as err:
        _LOGGER.warning("House Plan: coordinate migration rejected before writing (%s)", err.code)
        return replace(pair, coordinate_failure="snapshot_unavailable"
                       if err.code == "migration_source_unavailable" else "write_rejected")
    return ResolvedStorePair(await runtime.config_store.async_load() or {},
                             await runtime.store.async_load() or {},
                             pair.recovered_kind or "scale_migration")


async def async_migrate_lighting(runtime: HouseplanData, pair: ResolvedStorePair) -> ResolvedStorePair:
    from .core.lighting_settings import LIGHTING_BACKUP, materialize_plan_lighting

    return await _async_migrate_appearance(runtime, pair, "lighting_migration",
                                          "lighting_source", LIGHTING_BACKUP, materialize_plan_lighting)


async def async_migrate_finish_appearance(runtime: HouseplanData, pair: ResolvedStorePair) -> ResolvedStorePair:
    from .core.finish_appearance import (
        FINISH_APPEARANCE_BACKUP,
        materialize_plan_finish_appearance,
    )

    return await _async_migrate_appearance(runtime, pair, "finish_appearance_migration",
                                          "finish_appearance_source", FINISH_APPEARANCE_BACKUP,
                                          materialize_plan_finish_appearance)


async def _async_migrate_appearance(
    runtime: HouseplanData, pair: ResolvedStorePair, kind: str, source_key: str, backup_key: str,
    materialize: Callable[[dict], dict],
) -> ResolvedStorePair:
    """Verify a download-ready before-image, then converge both stores."""
    from .core.command_ports import PairCommitFailure
    from .import_export import ImportFailure
    from .plan_graph_source import load_source, logical_source, save_source
    from .websocket_api import _commit_pair

    hass = runtime.hass
    cd, ld = pair.config_data, pair.layout_data
    config = cd.get("config") or {}
    if hass is None or pair.coordinate_failure or not config.get("spaces"):
        return pair
    candidate = await hass.async_add_executor_job(materialize, config)
    if candidate is config:
        return pair
    layout = ld.get("layout") or {}
    previous = {key: value for key, value in ld.items() if key not in LAYOUT_STORE_CORE_KEYS}
    cr, lr = int(cd.get("rev", 0)), int(ld.get("rev", 0))
    # A previous units/config migration is not the before-image of this one.
    try:
        source = await hass.async_add_executor_job(logical_source, cd, ld)
        reference = await save_source(hass, source)
        if await load_source(hass, reference) != source:
            raise ValueError("appearance migration source differs")
    except (ValueError, OSError) as error:
        _LOGGER.warning("House Plan %s backup unavailable; leaving plan unchanged", kind, exc_info=error)
        return pair

    target = {"kind": kind, source_key: reference, "config": candidate, "layout": layout,
              "config_rev": cr + 1, "layout_rev": lr, "final_metadata": {**previous, backup_key: reference}}
    rollback = {"kind": kind + "_rollback", source_key: reference, "config": config,
                "layout": layout, "config_rev": cr, "layout_rev": lr, "final_metadata": previous}
    try:
        await _commit_pair(runtime, target, rollback)
    except PairCommitFailure as error:
        if error.recovery_pending:
            raise
        _LOGGER.warning("House Plan %s rolled back; will retry at setup", kind)
        return pair
    except ImportFailure as error:
        _LOGGER.warning("House Plan %s rejected; leaving plan unchanged (%s)", kind, error.code)
        return pair
    return ResolvedStorePair(await runtime.config_store.async_load() or {},
                             await runtime.store.async_load() or {},
                             pair.recovered_kind or kind)


async def async_resolve_pending_pair(runtime: HouseplanData, *, startup: bool = False) -> ResolvedStorePair:
    """One locked load/write fence: recovery, then versioned canonical decode."""
    if runtime.coordinate_recovery:
        raise ValueError("House Plan coordinate recovery is required; the source pair is read-only")
    config_data = await runtime.config_store.async_load() or {}
    layout_data = await runtime.store.async_load() or {}
    pending = _pending_target(layout_data)
    if startup:
        proposed_config = pending["config"] if pending is not None else config_data.get("config") or {}
        proposed_layout = pending["layout"] if pending is not None else layout_data.get("layout") or {}
        try:
            require_supported_plan_format(proposed_config, proposed_layout,
                square_pending=layout_data.get("geom_pending") if pending is None else None)
        except ObsoletePlanFormat as error:
            # Keep the original pair and a pre-graph pending recovery together.
            return ResolvedStorePair(config_data, layout_data, coordinate_failure=error.code)
    migration_version(layout_data.get(CONFIG_MIGRATION_PASSPORT))
    recovered_kind = None
    if pending is not None:
        recovered = await async_converge_store_pair(
            runtime, pending, config_data=config_data, layout_data=layout_data,
        )
        config_data, layout_data = recovered.config_data, recovered.layout_data
        recovered_kind = recovered.recovered_kind
        if "house_files" in pending:
            from .command_adapter import house_resources

            try:
                await house_resources(runtime).recovery_complete(pending["house_files"]["descriptor"])
            except Exception:  # noqa: BLE001 - both stores already converged
                _LOGGER.warning("House Plan: recovered house staging cleanup deferred", exc_info=True)
    config = config_data.get("config")
    if isinstance(config, dict):
        migrated = decode_pair(config, layout_data.get("layout") or {},
            passport=layout_data.get(CONFIG_MIGRATION_PASSPORT))
        config_changed = migrated.config != config
        layout_changed = migrated.layout != (layout_data.get("layout") or {})
        if config_changed or layout_changed:
            # A refused upgrade must leave both source stores as they were, so
            # the whole route is proven before its first step is written.
            if runtime.hass is not None and not has_current_coordinates(migrated.config):
                try:
                    await _async_convert_pair(runtime.hass, migrated.config, migrated.layout)
                except ValueError as err:
                    return ResolvedStorePair(config_data=config_data, layout_data=layout_data,
                        recovered_kind=recovered_kind, coordinate_failure="source_invalid",
                        coordinate_diagnostic=geometry_diagnostic(err))
            # Stored reads retain their existing tolerant contract (including
            # historical omitted titles). Strict input schema/host validators
            # remain at import and write boundaries. This decoder changes only
            # proven values; applying today's full schema here would drop old
            # fields or add unrelated defaults before a user edits anything.
            config_rev = int(config_data.get("rev", 0))
            layout_rev = int(layout_data.get("rev", 0))
            metadata = {key: value for key, value in layout_data.items()
                if key not in {*LAYOUT_STORE_CORE_KEYS, OPTIMIZE_PENDING, "geom_pending"}}
            metadata.setdefault(CONFIG_MIGRATION_BACKUP, {
                "version": CONFIG_MIGRATION_VERSION,
                "config_data": copy.deepcopy(config_data),
                "layout_data": copy.deepcopy(layout_data),
            })
            metadata[CONFIG_MIGRATION_PASSPORT] = {
                **(layout_data.get(CONFIG_MIGRATION_PASSPORT) or {}),
                "version": CONFIG_MIGRATION_VERSION, "steps": list(migrated.steps),
            }
            target = {
                "kind": "config_migration", "config": migrated.config,
                "layout": migrated.layout, "config_rev": config_rev + config_changed,
                "layout_rev": layout_rev + layout_changed, "final_metadata": metadata,
            }
            # The original pair and target are durable before either half can
            # change. The common resolver resumes this exact intent after a
            # crash; success is not published while only one half is saved.
            await async_save_layout_state(runtime, layout_data,
                layout_data.get("layout") or {}, layout_rev,
                metadata={**metadata, OPTIMIZE_PENDING: target}, replace_metadata=True)
            return await async_converge_store_pair(runtime, target,
                config_data=config_data,
                layout_data=await runtime.store.async_load() or {})
    if (history := getattr(runtime, "marker_history", None)) is not None:
        history.observe_identity({}, config_data.get("config") or {},
            exclude_session=getattr(runtime, "marker_history_owner", None))
    return ResolvedStorePair(config_data=config_data, layout_data=layout_data,
        recovered_kind=recovered_kind)
