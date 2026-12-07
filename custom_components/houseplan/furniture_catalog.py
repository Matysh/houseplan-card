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
    decode_json,
    digest,
    encode,
    manifest_ref,
    parse_manifest,
    validate_pointer,
    validate_ref,
)
from .core.plans import atomic_write

_LOGGER = logging.getLogger(__name__)
_CATALOG = "houseplan_stock_furniture"
_CHECK_INTERVAL = 24 * 60 * 60
_LATEST_POINTER = "latest-material-finishes.json"
_FALLBACK_POINTER = "latest.json"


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


class FurnitureCatalog:
    def __init__(self, hass: HomeAssistant) -> None:
        self.hass = hass
        self.store = CatalogStore(Path(hass.config.path(CATALOG_DIR)))
        self.active: tuple[dict, dict] | None = None
        self.historical: dict[str, dict] = {}
        self.requested: dict[str, dict] = {}
        self.enabled = True
        self.error: str | None = None
        self.checked_until = 0.0
        self.retry_in = 300
        self.etag: str | None = None
        self.etag_source: str | None = None
        self.job: asyncio.Task[None] | None = None
        self.publishing = False
        self.historical_until = 0.0
        self.lock = asyncio.Lock()
        self.initialized = False

    async def initialize(self) -> None:
        async with self.lock:
            if self.initialized:
                return
            try:
                options = await self.hass.async_add_executor_job(_read_options, self.store)
                self.enabled = options.get("automatic", True) is not False
                if options.get("pointer") == _LATEST_POINTER:
                    self.checked_until = float(options.get("next_check", 0))
                    source = options.get("etag_source")
                    if source in (_LATEST_POINTER, _FALLBACK_POINTER) and isinstance(options.get("etag"), str):
                        self.etag = options["etag"]
                        self.etag_source = source
            except (OSError, ValueError, TypeError, KeyError):
                self.error = "catalog_invalid"
            try:
                self.active = await self.hass.async_add_executor_job(self.store.active)
                await self._restore_cached()
            except (OSError, ValueError, TypeError, KeyError):
                self.error = "catalog_invalid"
            self.initialized = True

    async def _save_options(self) -> None:
        await self.hass.async_add_executor_job(
            atomic_write, self.store.path / "settings.json",
            encode({
                "automatic": self.enabled,
                "pointer": _LATEST_POINTER,
                "next_check": self.checked_until,
                "etag": self.etag,
                "etag_source": self.etag_source,
            }),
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
        now = time.time()
        missing = any(sha not in self.historical and (not self.active or sha != self.active[0]["sha256"])
                      for sha in self.requested)
        if self.enabled and not self.job and (now >= self.checked_until or (missing and now >= self.historical_until)):
            self.job = self.hass.async_create_task(self._refresh(), "houseplan-furniture-catalog")

    def snapshot(self) -> dict:
        return {"automatic": self.enabled, "loading": bool(self.job), "error": self.error,
                "reference": self.active[0] if self.active else None,
                "manifest": self.active[1] if self.active else None,
                "historical": [{"reference": self.requested[sha], "manifest": manifest}
                               for sha, manifest in self.historical.items()
                               if not self.active or self.active[0]["sha256"] != sha]}

    async def settings(self, automatic: bool) -> None:
        self.enabled = automatic
        if not automatic and self.job and not self.publishing:
            # Publication is serialized separately. Completed content writes are
            # immutable and may still be reused by an eventual resumed download.
            self.job.cancel()
        async with self.lock:
            await self._save_options()

    async def _get(self, path: str, limit: int, *, conditional: bool = False,
                   optional: bool = False) -> tuple[bytes | None, str | None]:
        session = async_get_clientsession(self.hass)
        headers = {"If-None-Match": self.etag} if conditional and self.etag and self.etag_source == path else None
        async with session.get(f"{CATALOG_ORIGIN}/v1/{path}", headers=headers, allow_redirects=False,
                               timeout=ClientTimeout(total=40)) as response:
            if headers and response.status == 304:
                return None, self.etag
            if optional and response.status == 404:
                return None, None
            if response.status != 200:
                raise CatalogError("catalog_unavailable")
            return await _bounded_body(response, limit), response.headers.get("ETag")

    async def _objects(self, manifest: dict) -> None:
        for sha, row in manifest["objects"].items():
            if not self.enabled:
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

    async def _refresh(self) -> None:
        try:
            async with self.lock:
                if not self.enabled:
                    return
                if time.time() >= self.checked_until:
                    await self._check_latest()
                if self.enabled:
                    await self._fetch_history()
                    await self.hass.async_add_executor_job(self.store.prune)
        finally:
            self.job = None

    async def _check_latest(self) -> None:
        try:
            source = _LATEST_POINTER
            pointer_raw, etag = await self._get(source, MAX_MANIFEST, conditional=bool(self.active), optional=True)
            if pointer_raw is None and etag is None:
                source = _FALLBACK_POINTER
                pointer_raw, etag = await self._get(source, MAX_MANIFEST, conditional=bool(self.active))
            if pointer_raw is not None:
                pointer = validate_pointer(pointer_raw)
                ref = validate_ref({k: pointer[k] for k in ("format", "version", "sha256")})
                if not self.active:
                    archive = pointer["archive"]
                    raw_zip, _ = await self._get(f"packages/{archive['sha256']}.zip", archive["bytes"])
                    if raw_zip is None or digest(raw_zip) != archive["sha256"]:
                        raise CatalogError("archive_integrity")
                    installed = await self.hass.async_add_executor_job(self.store.import_archive, raw_zip, ref, False)
                    if self.enabled:
                        raw = await self.hass.async_add_executor_job(self.store.manifest_path(ref["sha256"]).read_bytes)
                        await self._commit(raw, installed[1])
                elif self.active[0] != ref:
                    update, _ = await self._get(f"manifests/{ref['sha256']}.json", MAX_MANIFEST)
                    if update is None or digest(update) != ref["sha256"]:
                        raise CatalogError("manifest_integrity")
                    manifest = parse_manifest(update)
                    if manifest_ref(manifest, digest(update)) != ref:
                        raise CatalogError("manifest_integrity")
                    if any(key not in manifest["items"] for key in self.active[1]["items"]):
                        raise CatalogError("catalog_removed_symbol")
                    if any(manifest.get("aliases", {}).get(key) != target
                           for key, target in self.active[1].get("aliases", {}).items()):
                        raise CatalogError("catalog_changed_alias")
                    await self._objects(manifest)
                    if self.enabled:
                        await self._commit(update, manifest)
            self.etag = etag
            self.etag_source = source if etag else None
            self.error = None
            self.retry_in = 300
            self.checked_until = time.time() + _CHECK_INTERVAL
            await self._save_options()
        except (OSError, ValueError, TypeError, zipfile.BadZipFile, ClientError, KeyError) as error:
            self.error = str(error) if isinstance(error, CatalogError) else "catalog_unavailable"
            self.checked_until = time.time() + self.retry_in
            self.retry_in = min(self.retry_in * 2, 3600)
            _LOGGER.debug("House Plan furniture catalog update failed", exc_info=True)

    async def install(self, raw: bytes) -> None:
        async with self.lock:
            installed = await self.hass.async_add_executor_job(self.store.import_archive, raw, None, False)
            ref, manifest = installed
            if ref["sha256"] in self.requested and self.active and self.active[0] != ref:
                self.historical[ref["sha256"]] = manifest
            else:
                manifest_raw = await self.hass.async_add_executor_job(self.store.manifest_path(ref["sha256"]).read_bytes)
                await self._commit(manifest_raw, manifest)
            self.etag = None
            self.etag_source = None
            self.error = None
            self.checked_until = time.time() + _CHECK_INTERVAL
            await self._save_options()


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
        if request.query.get("view") == "3d":
            catalog.start()
        return web.json_response(catalog.snapshot(), headers={"Cache-Control": "no-store"})

    async def post(self, request: web.Request) -> web.Response:
        if not getattr(request.get("hass_user"), "is_admin", False):
            return web.json_response({"error": "forbidden"}, status=403)
        catalog = get_catalog(request.app[KEY_HASS])
        await catalog.initialize()
        try:
            if request.content_type == "application/zip":
                await catalog.install(await _bounded_body(request, MAX_ARCHIVE))
            else:
                value = decode_json(await _bounded_body(request, 4096), 4096)
                if not isinstance(value, dict) or type(value.get("automatic")) is not bool:
                    raise CatalogError("invalid_preference")
                await catalog.settings(value["automatic"])
        except (ValueError, TypeError, OSError, zipfile.BadZipFile, KeyError) as error:
            return web.json_response({"error": str(error) if isinstance(error, CatalogError) else "invalid_package"},
                                     status=400)
        return web.json_response(catalog.snapshot(), headers={"Cache-Control": "no-store"})
