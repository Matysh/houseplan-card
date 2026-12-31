"""Authenticated delivery of the installation-wide furniture catalog."""
from __future__ import annotations

import asyncio
import logging
import time
import zipfile
from functools import partial
from pathlib import Path

from aiohttp import ClientError, ClientResponse, ClientTimeout, web
from homeassistant.components.http import HomeAssistantView
from homeassistant.components.http.const import KEY_HASS
from homeassistant.core import HomeAssistant
from homeassistant.helpers.aiohttp_client import async_get_clientsession

from .core.furniture_catalog import (
    CATALOG_DIR,
    CATALOG_ORIGIN,
    MAX_ARCHIVE,
    MAX_MANIFEST,
    CatalogError,
    CatalogStore,
    catalog_version_key,
    decode_json,
    digest,
    encode,
    manifest_ref,
    parse_manifest,
    validate_pointer,
)
from .core.plans import atomic_write

_LOGGER = logging.getLogger(__name__)
_CATALOG = "houseplan_stock_furniture"
_CHECK_INTERVAL = 24 * 60 * 60
_REQUEST_TIMEOUT = ClientTimeout(total=40)
# The whole package is one request on a first install, and a retry starts it over.
# A stalled download still ends early: it holds the lock a manual upload waits for.
_ARCHIVE_TIMEOUT = ClientTimeout(total=300, sock_connect=40, sock_read=40)
_LATEST_POINTER = "latest-material-finishes.json"
_FALLBACK_POINTER = "latest.json"
_RECOMMENDATION = Path(__file__).with_name("furniture_catalog_recommendation.json")
_CHECK_ERRORS = (OSError, ValueError, TypeError, zipfile.BadZipFile, ClientError, KeyError)


async def _bounded_body(message: web.Request | ClientResponse, limit: int) -> bytes:
    if message.content_length is not None and message.content_length > limit:
        raise CatalogError("pack_size")
    data = bytearray()
    async for chunk in message.content.iter_chunked(64 * 1024):
        if len(data) + len(chunk) > limit:
            raise CatalogError("pack_size")
        data.extend(chunk)
    return bytes(data)


def _read_options(store: CatalogStore) -> dict:
    try:
        value = decode_json((store.path / "settings.json").read_bytes(), 4096)
        return value if isinstance(value, dict) else {}
    except FileNotFoundError:
        return {}


def _read_recommendation() -> dict | None:
    try:
        pointer = validate_pointer(_RECOMMENDATION.read_bytes())
        if catalog_version_key(pointer["version"]) is None:
            raise CatalogError("invalid_reference")
        return pointer
    except _CHECK_ERRORS:
        _LOGGER.warning("House Plan's furniture catalog recommendation is unavailable", exc_info=True)
        return None


def _pointer_ref(pointer: dict) -> dict:
    return {key: pointer[key] for key in ("format", "version", "sha256")}


class FurnitureCatalog:
    def __init__(self, hass: HomeAssistant) -> None:
        self.hass = hass
        self.store = CatalogStore(Path(hass.config.path(CATALOG_DIR)))
        self.active: tuple[dict, dict] | None = None
        self.historical: dict[str, dict] = {}
        self.requested: dict[str, dict] = {}
        self.enabled = True
        self.managed_by_host = False
        self.recommendation: dict | None = None
        self.error: str | None = None
        self.read_error = False
        self.latest_error = False
        self.manual_result: str | None = None
        self.checked_until = 0.0
        self.retry_in = 300
        self.etag: str | None = None
        self.etag_source: str | None = None
        self.job: asyncio.Task[str | None] | None = None
        self.manual_job: asyncio.Task[None] | None = None
        self.publishing = False
        self.historical_until = 0.0
        self.lock = asyncio.Lock()
        self.initialized = False

    async def initialize(self) -> None:
        # An initialized reader must not wait behind a catalog download:
        # GETs then expose the live loading snapshot, and POSTs can join it.
        if self.initialized:
            return
        async with self.lock:
            if self.initialized:
                return
            options: dict = {}
            try:
                options = await self.hass.async_add_executor_job(_read_options, self.store)
                self.enabled = options.get("automatic", True) is not False
                self.managed_by_host = options.get("managedBy") == "host"
                if options.get("pointer") == _LATEST_POINTER:
                    self.checked_until = float(options.get("next_check", 0))
                    source = options.get("etag_source")
                    if source in (_LATEST_POINTER, _FALLBACK_POINTER) and isinstance(options.get("etag"), str):
                        self.etag = options["etag"]
                        self.etag_source = source
            except (OSError, ValueError, TypeError, KeyError):
                self.error = "catalog_invalid"
            self.recommendation = await self.hass.async_add_executor_job(_read_recommendation)
            try:
                self.active = await self.hass.async_add_executor_job(self.store.active)
                await self._restore_cached()
            except (OSError, ValueError, TypeError, KeyError):
                self.error = "catalog_invalid"
                self.read_error = True
            if (self.recommendation and self._should_install(self.recommendation)
                    and options.get("recommendation_sha256") != self.recommendation["sha256"]):
                self.checked_until = 0.0
            self.initialized = True

    async def _save_options(self) -> None:
        options = {
            "automatic": self.enabled,
            "pointer": _LATEST_POINTER,
            "next_check": self.checked_until,
            "etag": self.etag,
            "etag_source": self.etag_source,
            "recommendation_sha256": self.recommendation["sha256"] if self.recommendation else None,
        }
        if self.managed_by_host:
            options["managedBy"] = "host"
        await self.hass.async_add_executor_job(
            atomic_write, self.store.path / "settings.json", encode(options),
        )

    async def _restore_cached(self) -> None:
        refs = await self.hass.async_add_executor_job(self.store.historical)
        self.requested = {ref["sha256"]: ref for ref in refs}
        for sha, ref in self.requested.items():
            try:
                self.historical[sha] = await self.hass.async_add_executor_job(self.store.read_manifest, ref)
            except (OSError, CatalogError):
                continue

    def restored(self, refs: list[dict]) -> None:
        self.hass.async_create_task(self._remember_restored(refs), "houseplan-furniture-restored")

    async def _remember_restored(self, refs: list[dict]) -> None:
        await self.initialize()
        try:
            async with self.lock:
                await self.hass.async_add_executor_job(self.store.remember, refs)
                await self._restore_cached()
                self.historical_until = 0
        except (OSError, CatalogError):
            _LOGGER.warning("House Plan could not retain furniture catalog references", exc_info=True)
        self.start()

    def start(self) -> None:
        if self.managed_by_host or self.manual_job:
            return
        now = time.time()
        missing = any(sha not in self.historical and (not self.active or sha != self.active[0]["sha256"])
                      for sha in self.requested)
        if self.enabled and not self.job and (now >= self.checked_until or (missing and now >= self.historical_until)):
            self.job = self.hass.async_create_task(self._refresh(), "houseplan-furniture-catalog")

    def snapshot(self) -> dict:
        installed = self.active[0] if self.active else None
        recommended = _pointer_ref(self.recommendation) if self.recommendation else None
        archive_url = (f"{CATALOG_ORIGIN}/v1/packages/{self.recommendation['archive']['sha256']}.zip"
                       if self.recommendation else None)
        actual = catalog_version_key(installed["version"]) if installed else None
        minimum = catalog_version_key(recommended["version"]) if recommended else None
        if self.read_error:
            recommendation_state = "unavailable"
        elif not installed:
            recommendation_state = "missing"
        elif actual is None or minimum is None:
            recommendation_state = "unknown"
        else:
            recommendation_state = "outdated" if actual < minimum else "current"
        return {"automatic": self.enabled, "loading": bool(self.job or self.manual_job), "error": self.error,
                "reference": self.active[0] if self.active else None,
                "manifest": self.active[1] if self.active else None,
                "status": {"recommended": recommended, "archiveUrl": archive_url,
                           "recommendationState": recommendation_state,
                           "managedBy": "host" if self.managed_by_host else "integration",
                           "refreshing": bool(self.manual_job), "result": self.manual_result,
                           "latestError": self.latest_error},
                "historical": [{"reference": self.requested[sha], "manifest": manifest}
                               for sha, manifest in self.historical.items()
                               if not self.active or self.active[0]["sha256"] != sha]}

    async def read_host_status(self) -> None:
        if not self.managed_by_host:
            return
        async with self.lock:
            try:
                active = await self.hass.async_add_executor_job(self.store.active)
                if active is not None or self.active is None:
                    self.active = active
                    self.read_error = False
                else:
                    self.read_error = True
            except (OSError, ValueError, TypeError, KeyError, AttributeError):
                self.read_error = True

    def request_refresh(self) -> None:
        if self.managed_by_host:
            raise CatalogError("catalog_managed_by_host")
        if self.manual_job:
            return
        self.manual_result = None
        self.manual_job = self.hass.async_create_task(
            self._manual_refresh(self.job), "houseplan-furniture-refresh",
        )

    async def settings(self, automatic: bool) -> None:
        self.enabled = automatic
        if not automatic and self.job and not self.publishing:
            # Publication is serialized separately. Completed content writes are
            # immutable and may still be reused by an eventual resumed download.
            self.job.cancel()
        async with self.lock:
            await self._save_options()

    async def _get(self, path: str, limit: int, *, conditional: bool = False,
                   optional: bool = False,
                   timeout: ClientTimeout = _REQUEST_TIMEOUT) -> tuple[bytes | None, str | None]:
        session = async_get_clientsession(self.hass)
        headers = {"If-None-Match": self.etag} if conditional and self.etag and self.etag_source == path else None
        async with session.get(f"{CATALOG_ORIGIN}/v1/{path}", headers=headers, allow_redirects=False,
                               timeout=timeout) as response:
            if headers and response.status == 304:
                return None, self.etag
            if optional and response.status == 404:
                return None, None
            if response.status != 200:
                raise CatalogError("catalog_unavailable")
            return await _bounded_body(response, limit), response.headers.get("ETag")

    async def _objects(self, manifest: dict, *, one_shot: bool = False) -> None:
        for sha, row in manifest["objects"].items():
            if not (self.enabled or one_shot):
                raise asyncio.CancelledError
            if await self.hass.async_add_executor_job(self.store.has, sha, row):
                continue
            raw, _ = await self._get(f"objects/{sha}.{row['kind']}", row["bytes"])
            if raw is None:
                raise CatalogError("object_integrity")
            await self.hass.async_add_executor_job(self.store.put, raw, sha, row)

    async def _commit(self, raw: bytes, manifest: dict) -> None:
        self.publishing = True
        try:
            ref = await self.hass.async_add_executor_job(self.store.commit, raw, manifest)
            self.active = ref, manifest
            self.read_error = False
        finally:
            self.publishing = False

    async def _fetch_history(self) -> None:
        now = time.time()
        if now < self.historical_until:
            return
        self.historical_until = now + 300
        for sha, ref in self.requested.items():
            if sha in self.historical or (self.active and self.active[0]["sha256"] == sha):
                continue
            try:
                raw, _ = await self._get(f"manifests/{sha}.json", MAX_MANIFEST)
                if raw is None or digest(raw) != sha:
                    raise CatalogError("manifest_integrity")
                manifest = parse_manifest(raw)
                if manifest_ref(manifest, sha) != ref:
                    raise CatalogError("manifest_integrity")
                await self._objects(manifest)
                await self.hass.async_add_executor_job(partial(self.store.commit, raw, manifest, activate=False))
                self.historical[sha] = manifest
            except (OSError, ValueError, ClientError):
                self.error = "catalog_unavailable"
                _LOGGER.debug("House Plan archived furniture catalog unavailable", exc_info=True)

    async def _refresh(self) -> str | None:
        try:
            async with self.lock:
                if not self.enabled:
                    return None
                result = None
                if time.time() >= self.checked_until:
                    result = await self._check_latest()
                if self.enabled:
                    await self._fetch_history()
                    await self.hass.async_add_executor_job(self.store.prune)
                return result
        finally:
            self.job = None

    async def _manual_refresh(self, automatic: asyncio.Task[str | None] | None) -> None:
        try:
            result = None
            if automatic:
                try:
                    result = await asyncio.shield(automatic)
                except asyncio.CancelledError:
                    if not automatic.cancelled():
                        raise
            if result is None:
                async with self.lock:
                    result = await self._check_latest(one_shot=True)
            self.manual_result = result
        finally:
            self.manual_job = None

    def _should_install(self, pointer: dict) -> bool:
        if self.active is None:
            return True
        if self.active[0] == _pointer_ref(pointer):
            return False
        current = catalog_version_key(self.active[0]["version"])
        target = catalog_version_key(pointer["version"])
        return current is not None and target is not None and target > current

    def _preferred_pointer(self, latest: dict | None) -> dict | None:
        if self.recommendation is None:
            return latest
        if latest is not None:
            remote = catalog_version_key(latest["version"])
            pinned = catalog_version_key(self.recommendation["version"])
            if remote is not None and pinned is not None and remote >= pinned:
                return latest
        return self.recommendation

    async def _latest(self) -> tuple[dict | None, str | None, str]:
        source = _LATEST_POINTER
        pointer_raw, etag = await self._get(source, MAX_MANIFEST, conditional=bool(self.active), optional=True)
        if pointer_raw is None and etag is None:
            source = _FALLBACK_POINTER
            pointer_raw, etag = await self._get(source, MAX_MANIFEST, conditional=bool(self.active))
        return validate_pointer(pointer_raw) if pointer_raw is not None else None, etag, source

    async def _install_pointer(self, pointer: dict, *, one_shot: bool) -> bool:
        ref = _pointer_ref(pointer)
        if not self.active:
            archive = pointer["archive"]
            raw_zip, _ = await self._get(f"packages/{archive['sha256']}.zip", archive["bytes"],
                                         timeout=_ARCHIVE_TIMEOUT)
            if raw_zip is None or len(raw_zip) != archive["bytes"] or digest(raw_zip) != archive["sha256"]:
                raise CatalogError("archive_integrity")
            installed = await self.hass.async_add_executor_job(self.store.import_archive, raw_zip, ref, False)
            raw = await self.hass.async_add_executor_job(self.store.manifest_path(ref["sha256"]).read_bytes)
            manifest = installed[1]
        else:
            update, _ = await self._get(f"manifests/{ref['sha256']}.json", MAX_MANIFEST)
            if update is None or digest(update) != ref["sha256"]:
                raise CatalogError("manifest_integrity")
            raw = update
            manifest = parse_manifest(raw)
            if manifest_ref(manifest, ref["sha256"]) != ref:
                raise CatalogError("manifest_integrity")
            if any(key not in manifest["items"] for key in self.active[1]["items"]):
                raise CatalogError("catalog_removed_symbol")
            if any(manifest.get("aliases", {}).get(key) != target
                   for key, target in self.active[1].get("aliases", {}).items()):
                raise CatalogError("catalog_changed_alias")
            await self._objects(manifest, one_shot=one_shot)
        if self.enabled or one_shot:
            await self._commit(raw, manifest)
            return True
        return False

    async def _check_latest(self, *, one_shot: bool = False) -> str | None:
        try:
            try:
                latest, etag, source = await self._latest()
            except _CHECK_ERRORS:
                if self.recommendation is None or not self._should_install(self.recommendation):
                    raise
                latest, etag, source = None, None, _LATEST_POINTER
            pointer = self._preferred_pointer(latest)
            result = "unchanged"
            if pointer and self._should_install(pointer):
                if not await self._install_pointer(pointer, one_shot=one_shot):
                    return None
                result = "updated"
            self.etag = etag
            self.etag_source = source if etag else None
            self.error = None
            self.latest_error = False
            self.retry_in = 300
            self.checked_until = time.time() + _CHECK_INTERVAL
            try:
                await self._save_options()
            except OSError:
                _LOGGER.warning("Could not save House Plan catalog check time", exc_info=True)
            return result
        except _CHECK_ERRORS as error:
            self.error = str(error) if isinstance(error, CatalogError) else "catalog_unavailable"
            self.latest_error = True
            self.checked_until = time.time() + self.retry_in
            self.retry_in = min(self.retry_in * 2, 3600)
            _LOGGER.debug("House Plan furniture catalog update failed", exc_info=True)
            return "failed"

    async def install(self, raw: bytes) -> str:
        async with self.lock:
            active = self.active[0] if self.active else None
            current = catalog_version_key(active["version"]) if active else None
            requested = set(self.requested)

            def older(ref: dict) -> bool:
                candidate = catalog_version_key(ref["version"])
                return current is not None and candidate is not None and candidate < current

            def check_reference(ref: dict) -> None:
                if older(ref) and ref["sha256"] not in requested:
                    raise CatalogError("catalog_older")

            ref, manifest = await self.hass.async_add_executor_job(partial(
                self.store.import_archive, raw, activate=False, check_reference=check_reference,
            ))
            historical = older(ref) and ref["sha256"] in requested
            if historical:
                self.historical[ref["sha256"]] = manifest
            else:
                manifest_raw = await self.hass.async_add_executor_job(self.store.manifest_path(ref["sha256"]).read_bytes)
                await self._commit(manifest_raw, manifest)
            self.etag = None
            self.etag_source = None
            self.error = None
            self.latest_error = False
            self.manual_result = None
            self.checked_until = time.time() + _CHECK_INTERVAL
            try:
                await self._save_options()
            except OSError:
                _LOGGER.warning("Could not save furniture catalog check settings", exc_info=True)
            return "historical" if historical else "installed"


def get_catalog(hass: HomeAssistant) -> FurnitureCatalog:
    catalog = hass.data.get(_CATALOG)
    if catalog is None:
        catalog = hass.data[_CATALOG] = FurnitureCatalog(hass)
    return catalog


class FurnitureCatalogView(HomeAssistantView):
    url = "/api/houseplan/furniture/catalog"
    name = "api:houseplan:furniture:catalog"
    requires_auth = True

    async def get(self, request: web.Request) -> web.Response:
        catalog = get_catalog(request.app[KEY_HASS])
        await catalog.initialize()
        if request.query.get("status") == "1":
            await catalog.read_host_status()
        elif request.query.get("view") == "3d":
            catalog.start()
        # self.json compresses; the catalogue is about 400 KB and read on every open.
        return self.json(catalog.snapshot(), headers={"Cache-Control": "no-store"})

    async def post(self, request: web.Request) -> web.Response:
        if not getattr(request.get("hass_user"), "is_admin", False):
            return web.json_response({"error": "forbidden"}, status=403)
        catalog = get_catalog(request.app[KEY_HASS])
        await catalog.initialize()
        try:
            if request.content_type == "application/zip":
                result = await catalog.install(await _bounded_body(request, MAX_ARCHIVE))
                return web.json_response({**catalog.snapshot(), "installResult": result},
                                         headers={"Cache-Control": "no-store"})
            else:
                value = decode_json(await _bounded_body(request, 4096), 4096)
                if value == {"refresh": True} and type(value["refresh"]) is bool:
                    catalog.request_refresh()
                elif isinstance(value, dict) and type(value.get("automatic")) is bool:
                    await catalog.settings(value["automatic"])
                else:
                    raise CatalogError("invalid_preference")
        except (ValueError, TypeError, OSError, zipfile.BadZipFile, KeyError) as error:
            return web.json_response({"error": str(error) if isinstance(error, CatalogError) else "invalid_package"},
                                     status=400)
        return web.json_response(catalog.snapshot(), headers={"Cache-Control": "no-store"})
