"""HTTP endpoint for uploading House Plan manual files.

Files (PDF and the like) are uploaded not over WebSocket (its message size limit
breaks the connection on a large PDF) but via a plain multipart POST — like media in HA itself.
"""
from __future__ import annotations

import logging
import os
import tempfile
from functools import partial
from pathlib import Path

from aiohttp import web
from homeassistant.components.http import HomeAssistantView
from homeassistant.core import HomeAssistant

try:  # KEY_HASS — the modern way to access hass from the aiohttp application
    from homeassistant.components.http import KEY_HASS
except ImportError:  # older HA versions
    KEY_HASS = "hass"  # type: ignore[assignment]

from .asset_integrity import get_asset_integrity_verifier
from .auth import may_write
from .backup_files import durable_file_job
from .const import (
    ASSETS_DIR,
    CONTENT_URL,
    FILES_DIR,
    MAX_BACKGROUND_ASSET_BYTES,
    MAX_DECOR_ASSET_BYTES,
    MAX_EXPORT_BYTES,
    MAX_FILES_BYTES,
    MAX_FILES_COUNT,
    PLANS_DIR,
)
from .core.command_ports import CommandError
from .core.furniture_catalog import CATALOG_DIR, OBJECT_TYPES
from .core.model_assets import MAX_MODEL_BYTES, MODEL_MIME
from .core.plans import (
    TMP_PREFIX,
    QuotaError,
    attachment_directory,
    check_quota,
    publish_attachment,
    read_bounded,
)
from .decor_assets import (
    ASSET_EXTENSIONS,
    ASSET_ID_RE,
    DecorAssetError,
)
from .import_export import ImportFailure
from .store import get_data
from .validation import (
    FILE_EXTENSIONS,
    MAX_FILE_BYTES,
    MAX_PLAN_BYTES,
    PLAN_EXTENSIONS,
    file_ext,
    sanitize_filename,
    sanitize_marker_id,
    valid_space_id,
)

_LOGGER = logging.getLogger(__name__)

_CHUNK = 64 * 1024
# batch disk writes: one executor job per megabyte instead of per chunk
_FLUSH_AT = 1024 * 1024
_FORM_FIELD_BYTES = 1024
_MAX_FORM_PARTS = 8


class _MultipartLimit(ValueError):
    pass


async def _bounded_parts(request, names):
    """Do not let ignored parts bypass streaming body limits."""
    reader = await request.multipart()
    count = 0
    async for part in reader:
        count += 1
        if count > _MAX_FORM_PARTS:
            raise _MultipartLimit
        if part.name not in names:
            if await read_bounded(part, _FORM_FIELD_BYTES, _CHUNK) is None:
                raise _MultipartLimit
            continue
        yield part


_MIME = {
    ".pdf": "application/pdf",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".svg": "image/svg+xml",
    ".webp": "image/webp",
    ".glb": MODEL_MIME,
    ".gif": "image/gif",
    ".txt": "text/plain",
}


class HouseplanImportPreviewView(HomeAssistantView):
    """Upload a bounded JSON backup and return a server-side preview token."""

    url = "/api/houseplan/import/preview"
    name = "api:houseplan:import-preview"
    requires_auth = True

    async def post(self, request: web.Request) -> web.Response:
        hass: HomeAssistant = request.app[KEY_HASS]
        user = request.get("hass_user")
        if not may_write(hass, user):
            return web.json_response({"error": "unauthorized"}, status=403)
        runtime = get_data(hass)
        if runtime is None:
            return web.json_response({"error": "not_ready"}, status=503)
        policy = request.query.get("duplicate_policy", "skip")
        if policy not in ("skip", "virtual"):
            return web.json_response({"error": "invalid_format"}, status=400)
        declared = request.content_length
        if declared is not None and declared > MAX_EXPORT_BYTES:
            return web.json_response({"error": "too_large"}, status=413)
        blocks: list[bytes] = []
        size = 0
        async for block in request.content.iter_chunked(_CHUNK):
            size += len(block)
            if size > MAX_EXPORT_BYTES:
                return web.json_response({"error": "too_large"}, status=413)
            blocks.append(block)
        try:
            from .command_adapter import HttpPrincipal, plan_commands

            result = await plan_commands(hass, HttpPrincipal(request), runtime).import_preview(b"".join(blocks), policy)
        except (ImportFailure, CommandError) as err:
            status = 403 if err.code == "unauthorized" else 413 if err.code == "too_large" else 400
            return web.json_response({"error": err.code, "message": err.public_message}, status=status)
        except Exception:  # noqa: BLE001 - the HTTP boundary must answer 400, never leak a traceback
            _LOGGER.exception("House Plan import preview failed")
            return web.json_response({"error": "invalid_format"}, status=400)
        return web.json_response(result)


class HouseplanStructuralUploadView(HomeAssistantView):
    """Stage exact ordinary-command bytes; this endpoint never changes a plan."""

    url = "/api/houseplan/structural/upload"
    name = "api:houseplan:structural-upload"
    requires_auth = True

    async def post(self, request: web.Request) -> web.Response:
        from .command_adapter import HttpPrincipal, plan_commands
        from .structural_upload import UploadError

        hass = request.app[KEY_HASS]
        user = request.get("hass_user")
        if not may_write(hass, user):
            return web.json_response({"error": "unauthorized"}, status=403)
        runtime = get_data(hass)
        if runtime is None:
            return web.json_response({"error": "not_ready"}, status=503)
        try:
            result = await plan_commands(hass, HttpPrincipal(request), runtime).stage_structural(
                request.content.iter_chunked(_CHUNK), request.content_length,
            )
            return web.json_response(result)
        except (UploadError, CommandError) as err:
            status = 403 if err.code == "unauthorized" else 413 if err.code in {"too_large", "upload_capacity"} else 400
            return web.json_response({"error": err.code}, status=status)
        except (ConnectionError, ValueError):
            return web.json_response({"error": "invalid_format"}, status=400)


class HouseplanContentView(HomeAssistantView):
    """Authenticated read access to plans and marker files (audit B1).

    The directories used to be exposed as unauthenticated static paths, so
    anyone who could reach the HA endpoint could pull floor plans and uploaded
    manuals without logging in. This view keeps the same URLs but requires a
    Home Assistant session (or a signed path, which the frontend uses for
    <image href> inside the SVG).
    """

    url = "/api/houseplan/content/{kind}/{sub}/{name}"
    name = "api:houseplan:content"
    requires_auth = True

    async def get(self, request: web.Request, kind: str, sub: str, name: str) -> web.StreamResponse:
        hass: HomeAssistant = request.app[KEY_HASS]
        if kind not in ("plans", "files", "assets", "furniture"):
            return web.Response(status=404)
        safe_sub = sanitize_marker_id(sub)
        safe_name = sanitize_filename(name)
        if not safe_sub or not safe_name:
            return web.Response(status=404)
        root_dir = {"plans": PLANS_DIR, "files": FILES_DIR, "assets": ASSETS_DIR,
                    "furniture": f"{CATALOG_DIR}/objects"}[kind]
        base = Path(hass.config.path(root_dir)).resolve()
        # plans live flat in one directory: the sub segment is a placeholder ("_")
        if kind in ("assets", "furniture"):
            stem, suffix = Path(safe_name).stem, Path(safe_name).suffix.lower()
            extensions = {f".{key}" for key in OBJECT_TYPES} if kind == "furniture" else ASSET_EXTENSIONS
            if safe_sub != "_" or not ASSET_ID_RE.fullmatch(stem) or suffix not in extensions:
                return web.Response(status=404)
            path = (base / safe_name).resolve()
        elif kind == "files":
            try:
                path = (attachment_directory(base, safe_sub) / safe_name).resolve()
            except OSError:
                return web.Response(status=404)
        else:
            path = (base / safe_name).resolve()
        if path == base or not path.is_relative_to(base):
            return web.Response(status=404)

        suffix = path.suffix.lower()
        if kind in ("assets", "furniture"):
            verifier = get_asset_integrity_verifier(hass)
            if not await hass.async_add_executor_job(verifier.verify, path, path.stem):
                return web.Response(status=404)
        elif not await hass.async_add_executor_job(path.is_file):
            return web.Response(status=404)
        headers = {
            "Cache-Control": "private, max-age=31536000, immutable"
                if kind in ("assets", "furniture") else "private, max-age=3600",
            "Content-Type": _MIME.get(suffix, "application/octet-stream"),
            "X-Content-Type-Options": "nosniff",
        }
        if kind == "furniture" and suffix == ".glb":
            headers["Vary"] = "Authorization"
        if suffix == ".svg":
            # An uploaded SVG is user content served from Home Assistant's own
            # origin. Inside the card it is referenced by <image>, where scripts
            # never run — but the same url opened as a top-level document is a
            # live document of this origin, and a <script> in it reaches the
            # session's localStorage and API (HP-1454-01, 2026-07-28: uploading
            # needs write access, which by default every authenticated user has,
            # and the signed url is easy to hand to an admin).
            #
            # `sandbox` with no allow-* tokens drops the document into an opaque
            # origin: no scripts, no same-origin access, no forms. The explicit
            # directives below are belt and braces for older engines. Only SVG
            # gets this — a CSP on a PDF response can break the browser's built-in
            # viewer, and a raster image cannot execute anything in the first place.
            headers["Content-Security-Policy"] = (
                "sandbox; default-src 'none'; script-src 'none'; object-src 'none'; "
                "base-uri 'none'; form-action 'none'; style-src 'unsafe-inline'; img-src data:"
            )
        # FileResponse streams from disk: a 50 MB manual used to be read whole
        # into memory and copied into the response body, so a couple of parallel
        # downloads could push a small Home Assistant host into swap (HP-1454-06).
        return web.FileResponse(path, chunk_size=_CHUNK, headers=headers)


class HouseplanDecorAssetUploadView(HomeAssistantView):
    """POST one bounded custom decor resource and return its catalog row."""

    url = "/api/houseplan/assets/upload"
    name = "api:houseplan:decor-asset-upload"
    requires_auth = True

    async def post(self, request: web.Request) -> web.Response:
        hass: HomeAssistant = request.app[KEY_HASS]
        if not may_write(hass, request.get("hass_user")):
            return web.json_response({"error": "unauthorized"}, status=403)
        runtime = get_data(hass)
        if runtime is None:
            return web.json_response({"error": "not_ready"}, status=503)
        background = request.query.get("purpose") == "background"
        limit = MAX_BACKGROUND_ASSET_BYTES if background else MAX_MODEL_BYTES
        size_detail = {"reason": "file_bytes", "limit": MAX_BACKGROUND_ASSET_BYTES} if background else {}
        if request.content_length is not None and request.content_length > limit + _FLUSH_AT:
            return web.json_response({"error": "too_large", **size_detail}, status=413)
        filename: str | None = None
        declared_mime: str | None = None
        blocks: list[bytes] = []
        size = 0
        try:
            async for part in _bounded_parts(request, {"file"}):
                if filename is not None:
                    return web.json_response({"error": "invalid_format"}, status=400)
                filename = part.filename or "image"
                declared_mime = part.headers.get("Content-Type")
                is_model = Path(filename).suffix.lower() == ".glb"
                cap = MAX_BACKGROUND_ASSET_BYTES if background else MAX_MODEL_BYTES if is_model else MAX_DECOR_ASSET_BYTES
                while chunk := await part.read_chunk(_CHUNK):
                    size += len(chunk)
                    if size > cap:
                        detail = {"reason": "file_bytes", "limit": cap} if is_model else size_detail
                        return web.json_response({"error": "too_large", **detail}, status=413)
                    blocks.append(chunk)
        except _MultipartLimit:
            return web.json_response({"error": "too_large", **size_detail}, status=413)
        except Exception as err:  # noqa: BLE001 - malformed multipart boundary
            _LOGGER.warning("House Plan decor asset upload: multipart read error: %s", err)
            return web.json_response({"error": "invalid_format"}, status=400)
        if not filename:
            return web.json_response({"error": "invalid_format"}, status=400)

        from .command_adapter import HttpPrincipal, plan_commands

        try:
            result = await plan_commands(hass, HttpPrincipal(request), runtime).upload_asset(
                b"".join(blocks), filename, declared_mime, background=background,
            )
        except CommandError as err:
            return web.json_response({"error": err.code}, status=403 if err.code == "unauthorized" else 400)
        except DecorAssetError as err:
            status = (
                507 if err.code == "capacity_exceeded"
                else 413 if err.code == "too_large"
                else 400
            )
            body: dict[str, str | int] = {"error": err.code, "message": str(err)}
            if (background or Path(filename).suffix.lower() == ".glb") and err.reason is not None:
                body["reason"] = err.reason
                if err.maximum is not None:
                    body["limit"] = err.maximum
            return web.json_response(body, status=status)
        except OSError as err:
            _LOGGER.warning("House Plan decor asset upload: store failed: %s", err)
            return web.json_response({"error": "io_error"}, status=500)
        return web.json_response(result)


class HouseplanPlanUploadView(HomeAssistantView):
    """POST /api/houseplan/plans/upload — store one space plan, return its URL.

    The card used to send plans base64-encoded over WebSocket; above ~3 MiB the
    frame passed the 4 MiB message limit and HA closed the socket before
    `houseplan/plan/set` ever ran, so the advertised 8 MiB limit was a lie
    (#617). Multipart over HTTP has no such frame, and the body is bounded
    while it streams. The body is buffered in memory (<= MAX_PLAN_BYTES plus
    one chunk), like the decor view, and written by the same
    `store_plan_upload` that the WebSocket command uses.
    """

    url = "/api/houseplan/plans/upload"
    name = "api:houseplan:plan-upload"
    requires_auth = True

    async def post(self, request: web.Request) -> web.Response:
        hass: HomeAssistant = request.app[KEY_HASS]
        if not may_write(hass, request.get("hass_user")):
            return web.json_response({"error": "unauthorized"}, status=403)
        runtime = get_data(hass)
        if runtime is None:
            return web.json_response({"error": "not_ready"}, status=503)
        too_large = web.json_response(
            {"error": "too_large", "max_mb": MAX_PLAN_BYTES // 1024 // 1024}, status=413,
        )
        # Content-Length covers the multipart envelope too: reserve one batch
        # for it, like the other upload views, and let the streaming bound
        # below decide exactly.
        declared = request.content_length
        if declared is not None and declared > MAX_PLAN_BYTES + _FLUSH_AT:
            return too_large
        space_id: str | None = None
        ext: str | None = None
        raw: bytes | None = None
        try:
            async for part in _bounded_parts(request, {"file", "space_id", "ext"}):
                if part.name == "file":
                    if raw is not None:
                        return web.json_response({"error": "one_file_only"}, status=400)
                    raw = await read_bounded(part, MAX_PLAN_BYTES, _CHUNK)
                    if raw is None:
                        return too_large
                elif part.name in ("space_id", "ext"):
                    field = await read_bounded(part, _FORM_FIELD_BYTES, _CHUNK)
                    if field is None:
                        return too_large
                    value = field.decode("utf-8", "replace")
                    if part.name == "space_id":
                        space_id = value
                    else:
                        ext = value
        except _MultipartLimit:
            return too_large
        except Exception as err:  # noqa: BLE001 - a broken multipart stream must answer 400, not crash the view
            _LOGGER.warning("House Plan plan upload: multipart read error: %s", err)
            return web.json_response({"error": "bad_request"}, status=400)
        if space_id is None or not valid_space_id(space_id):
            return web.json_response({"error": "invalid_space_id"}, status=400)
        if ext not in PLAN_EXTENSIONS:
            return web.json_response({"error": "bad_ext"}, status=400)
        if raw is None:
            return web.json_response({"error": "no_file"}, status=400)

        from .command_adapter import HttpPrincipal, plan_commands

        try:
            result = await plan_commands(hass, HttpPrincipal(request), runtime).upload_plan(raw, space_id, ext)
        except CommandError as err:
            return web.json_response({"error": err.code}, status=403 if err.code == "unauthorized" else 400)
        except QuotaError as err:
            _LOGGER.warning("House Plan plan upload refused: %s", err.detail)
            return web.json_response({"error": err.reason, "detail": err.detail}, status=507)
        except OSError as err:
            _LOGGER.warning("House Plan plan upload: could not store the file: %s", err)
            return web.json_response({"error": "io_error"}, status=500)
        return web.json_response(result)


class HouseplanUploadView(HomeAssistantView):
    """POST /api/houseplan/upload — save a marker file, return its URL."""

    url = "/api/houseplan/upload"
    name = "api:houseplan:upload"
    requires_auth = True

    async def post(self, request: web.Request) -> web.Response:
        hass: HomeAssistant = request.app[KEY_HASS]
        if not may_write(hass, request.get("hass_user")):
            return web.json_response({"error": "unauthorized"}, status=403)

        files_root = Path(hass.config.path(FILES_DIR))
        runtime = get_data(hass)
        if runtime is None:
            return web.json_response({"error": "not_ready"}, status=503)
        from .command_adapter import HaWriteAuthority, HttpPrincipal

        authority = HaWriteAuthority(hass, HttpPrincipal(request), runtime)

        # Content-Length includes multipart boundaries and headers, not just
        # file bytes. Reserve one streaming batch for that overhead and only
        # preflight the guaranteed payload floor; otherwise a tiny file at the
        # exact store boundary would be rejected by its envelope (#498). The
        # exact staged size is checked again under the same lock immediately
        # before promotion.
        declared_size = getattr(request, "content_length", None)
        if declared_size is not None and declared_size > 0:
            if declared_size > MAX_FILE_BYTES + _FLUSH_AT:
                return web.json_response(
                    {"error": "too_large", "max_mb": MAX_FILE_BYTES // 1024 // 1024},
                    status=413,
                )
            payload_floor = max(0, declared_size - _FLUSH_AT)
            if payload_floor:
                try:
                    async with runtime.upload_lock:
                        await hass.async_add_executor_job(
                            partial(
                                check_quota,
                                files_root,
                                payload_floor,
                                MAX_FILES_BYTES,
                                MAX_FILES_COUNT,
                            )
                        )
                except QuotaError as err:
                    return web.json_response(
                        {"error": err.reason, "detail": err.detail}, status=507
                    )
        marker_id = "misc"
        filename: str | None = None
        # Every temporary file this request creates, promoted or not. The outer
        # `finally` removes whatever is left: a dropped connection, a second
        # `file` part or a failure while promoting used to leave a `.upload-*`
        # behind for good, and the collector only ever walks marker folders, so
        # nothing would have picked it up (HP-1460-02).
        temps: list[Path] = []
        error: tuple[dict, int] | None = None

        def _new_tmp() -> Path:
            files_root.mkdir(parents=True, exist_ok=True)
            fd, name = tempfile.mkstemp(prefix=TMP_PREFIX, dir=str(files_root))
            os.close(fd)
            return Path(name)

        def _flush(target: Path, blocks: list[bytes]) -> None:
            with open(target, "ab") as fh:
                for block in blocks:
                    fh.write(block)

        def _cleanup(paths: list[Path]) -> None:
            for path in paths:
                try:
                    path.unlink()
                except OSError:
                    pass

        try:
            try:
                async for part in _bounded_parts(request, {"file", "marker_id"}):
                    if part.name == "marker_id":
                        field = await read_bounded(part, _FORM_FIELD_BYTES, _CHUNK)
                        if field is None:
                            raise _MultipartLimit
                        marker_id = sanitize_marker_id(field.decode("utf-8", "replace"))
                    elif part.name == "file":
                        if filename is not None:
                            # one upload per request: a second part would strand
                            # the first temporary file and make the response
                            # ambiguous about which url was returned
                            error = ({"error": "one_file_only"}, 400)
                            break
                        filename = part.filename or "file"
                        if file_ext(filename) not in FILE_EXTENSIONS:
                            error = ({"error": "bad_ext", "allowed": sorted(FILE_EXTENSIONS)}, 400)
                            break
                        # Stream to a temporary file instead of collecting the
                        # whole upload in memory and copying it again into one
                        # buffer: a 50 MB manual used to cost ~100 MB of RSS
                        # mid-request (HP-1454-06). Blocks are batched so this
                        # is one executor job per megabyte, not per 64 KB.
                        tmp = await durable_file_job(hass, _new_tmp, discard=lambda path: _cleanup([path]))
                        temps.append(tmp)
                        size = 0
                        pending: list[bytes] = []
                        buffered = 0
                        while chunk := await part.read_chunk(_CHUNK):
                            size += len(chunk)
                            if size > MAX_FILE_BYTES:
                                error = (
                                    {"error": "too_large", "max_mb": MAX_FILE_BYTES // 1024 // 1024},
                                    413,
                                )
                                break
                            pending.append(chunk)
                            buffered += len(chunk)
                            if buffered >= _FLUSH_AT:
                                await durable_file_job(hass, _flush, tmp, pending)
                                pending, buffered = [], 0
                        if error:
                            break
                        if pending:
                            await durable_file_job(hass, _flush, tmp, pending)
            except _MultipartLimit:
                error = ({"error": "too_large"}, 413)
            except Exception as err:  # noqa: BLE001 - a broken multipart stream must answer 400, not crash the view
                _LOGGER.warning("House Plan upload: multipart read error: %s", err)
                error = ({"error": "bad_request"}, 400)

            if error:
                return web.json_response(error[0], status=error[1])
            if not temps or not filename:
                return web.json_response({"error": "no_file"}, status=400)

            tmp_path = temps[0]

            def _check_and_promote() -> str:
                # The staged file already sits under files_root: hand it to
                # the quota as `incoming` only, not as stored usage too (#498).
                check_quota(
                    files_root,
                    tmp_path.stat().st_size,
                    MAX_FILES_BYTES,
                    MAX_FILES_COUNT,
                    exclude=tmp_path,
                    additional_disk_bytes=0,
                )
                return publish_attachment(tmp_path, attachment_directory(files_root, marker_id), filename)

            def _discard_publication(name: str) -> None:
                _cleanup([attachment_directory(files_root, marker_id) / name])

            try:
                async with runtime.upload_lock:
                    authority.ensure()
                    name = await durable_file_job(hass, _check_and_promote, discard=_discard_publication)
            except CommandError as err:
                return web.json_response({"error": err.code}, status=403)
            except QuotaError as err:
                _LOGGER.warning("House Plan upload refused: %s", err.detail)
                return web.json_response(
                    {"error": err.reason, "detail": err.detail}, status=507
                )
            except OSError as err:
                _LOGGER.warning("House Plan upload: could not store the file: %s", err)
                return web.json_response({"error": "io_error"}, status=500)
            return web.json_response(
                {"ok": True, "url": f"{CONTENT_URL}/files/{marker_id}/{name}", "name": filename}
            )
        finally:
            # BaseException too: cancelling the request task raises
            # asyncio.CancelledError, which an `except Exception` never saw —
            # an aborted large upload leaked its temporary file every time
            if temps:
                await durable_file_job(hass, _cleanup, list(temps))
