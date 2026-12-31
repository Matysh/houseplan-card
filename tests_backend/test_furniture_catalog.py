"""Stock furniture packages, retries and plan transfer references."""
import asyncio
import copy
import gzip
import io
import json
import zipfile
from time import time
from types import SimpleNamespace

import pytest

# FurnitureCatalog is an HA service for every test in this module (#436).
pytest.importorskip("homeassistant")

from PIL import Image
from homeassistant.components.http.const import KEY_HASS
from homeassistant.setup import async_setup_component
from test_house_archive import PNG, document
from test_model_assets import VERTICES, glb

from custom_components.houseplan.core import house_archive
from custom_components.houseplan.core.furniture_catalog import (
    CatalogError, CatalogStore, catalog_version_key, digest, encode, manifest_ref, parse_manifest,
)
from custom_components.houseplan.core.house_prefix import canonical_prefix
from custom_components.houseplan.core.model_assets import validate_model
from custom_components.houseplan import furniture_catalog as catalog_api
from custom_components.houseplan.furniture_catalog import FurnitureCatalog, FurnitureCatalogView


async def catalog_executor(func, *args):
    return await asyncio.to_thread(func, *args)


def catalog_hass(tmp_path):
    return SimpleNamespace(
        config=SimpleNamespace(path=lambda path: str(tmp_path / path)),
        data={}, async_add_executor_job=catalog_executor,
        async_create_task=lambda operation, _: asyncio.create_task(operation),
    )

def preview_bytes():
    buffer = io.BytesIO()
    Image.new("RGBA", (2, 2), "#96a4b8").save(buffer, "WEBP", lossless=True)
    return buffer.getvalue()


def catalog(version="first"):
    model = glb(lambda _: None, *VERTICES)
    preview = preview_bytes()
    model_hash, preview_hash = digest(model), digest(preview)
    item = {
        "name": {"en": "Chair", "ru": "Chair"}, "group": "furniture", "category": "chair",
        "width": 200, "depth": 100, "height": 200, "elevation": 0, "model": model_hash,
        "preview": preview_hash, "anchor": "base-center", "front": "positive-z",
        "fallback": [{"x": 0, "y": 0, "w": 1, "h": 1, "radius": 0, "bottom": 0, "top": 200}],
    }
    manifest = {"format": 1, "version": version, "items": {"chair": item},
                "objects": {model_hash: {"bytes": len(model), "kind": "glb", "model": validate_model(model).wire()},
                            preview_hash: {"bytes": len(preview), "kind": "webp"}}}
    return manifest, {f"objects/{model_hash}.glb": model, f"objects/{preview_hash}.webp": preview}


def archive(manifest, files):
    output = io.BytesIO()
    with zipfile.ZipFile(output, "w") as package:
        package.writestr("manifest.json", encode(manifest))
        for name, content in files.items():
            package.writestr(name, content)
    return output.getvalue()


def pointer(manifest, package):
    return {**manifest_ref(manifest, digest(encode(manifest))),
            "archive": {"bytes": len(package), "sha256": digest(package)}}


def test_catalog_calendar_order_and_unknown_labels():
    assert catalog_version_key("2026.12.07.9") < catalog_version_key("2026.12.07.10")
    assert catalog_version_key("2026.11.30.99") < catalog_version_key("2026.12.01.1")
    assert catalog_version_key("custom-version") is None
    assert catalog_version_key("2026.02.29.2") is None


@pytest.mark.asyncio
async def test_manual_refresh_deduplicates_bypasses_disabled_and_backoff_and_keeps_old_on_bad_manifest(tmp_path):
    service = FurnitureCatalog(catalog_hass(tmp_path))
    await service.initialize()
    initial, files = catalog("2026.12.07.8")
    first = archive(initial, files)
    await service.install(first)
    await service.settings(False)
    requested = asyncio.Event()
    release = asyncio.Event()
    calls = []
    pinned, _ = catalog("2026.12.07.10")
    remote, _ = catalog("2026.12.07.9")
    pin = pointer(pinned, archive(pinned, files))
    remote_ref = pointer(remote, archive(remote, files))
    service.recommendation = pin
    corrupt = True

    async def download(path, _limit, **_kwargs):
        calls.append(path)
        if path == "latest-material-finishes.json":
            requested.set()
            await release.wait()
            return encode(remote_ref), "etag"
        assert path == f"manifests/{pin['sha256']}.json"
        return (b"corrupt" if corrupt else encode(pinned)), None

    service._get = download
    service.request_refresh()
    await asyncio.wait_for(requested.wait(), timeout=2)
    task = service.manual_job
    assert service.snapshot()["status"]["refreshing"]
    service.request_refresh()
    assert service.manual_job is task
    # This configuration operation must not cancel the manual job.
    persist = asyncio.create_task(service.settings(False))
    await asyncio.sleep(0)
    release.set()
    await asyncio.wait_for(asyncio.gather(task, persist), timeout=2)
    assert len(calls) == 2
    assert service.snapshot()["status"]["result"] == "failed"
    assert service.snapshot()["status"]["recommendationState"] == "outdated"
    assert service.store.active()[0]["version"] == initial["version"]
    assert not service.enabled and service.checked_until > time()
    corrupt = False
    service.request_refresh()
    await service.manual_job
    assert len(calls) == 4  # Retry ignores backoff and still makes a single check.
    assert service.snapshot()["status"]["result"] == "updated"
    assert service.snapshot()["status"]["recommendationState"] == "current"
    assert service.store.active()[0]["version"] == pinned["version"]
    assert json.loads((service.store.path / "settings.json").read_bytes())["automatic"] is False


@pytest.mark.asyncio
@pytest.mark.parametrize("version,compatibility", [("2026.12.07.11", "current"), ("custom", "unknown")])
async def test_no_downgrade_for_either_update_path_and_historical_error_is_separate(tmp_path, version, compatibility):
    service = FurnitureCatalog(catalog_hass(tmp_path))
    await service.initialize()
    active, files = catalog(version)
    await service.install(archive(active, files))
    older, _ = catalog("2026.12.07.9")
    service.recommendation = pointer(older, archive(older, files))
    calls = []

    async def download(path, _limit, **_kwargs):
        calls.append(path)
        if path != "latest-material-finishes.json":
            raise CatalogError("catalog_unavailable")
        return encode(service.recommendation), None

    service._get = download
    service.checked_until = 0
    service.start()
    await service.job
    service.request_refresh()
    await service.manual_job
    assert calls == ["latest-material-finishes.json"] * 2
    assert service.store.active()[0]["version"] == version
    assert service.snapshot()["status"]["recommendationState"] == compatibility
    assert service.snapshot()["status"]["result"] == "unchanged"
    history, _ = catalog("2026.12.01.1")
    service.requested["1" * 64] = manifest_ref(history, "1" * 64)
    service.historical_until = 0
    await service._fetch_history()
    assert service.snapshot()["error"] == "catalog_unavailable"
    assert not service.snapshot()["status"]["latestError"]


async def test_catalog_is_compressed_on_the_wire(hass, hass_client, tmp_path, monkeypatch):
    service = FurnitureCatalog(catalog_hass(tmp_path))
    manifest, files = catalog("2026.12.07.12")
    service.store.import_archive(archive(manifest, files))
    monkeypatch.setattr(catalog_api, "get_catalog", lambda _: service)
    assert await async_setup_component(hass, "http", {})
    hass.http.register_view(FurnitureCatalogView)
    client = await hass_client()
    plain = await client.get(FurnitureCatalogView.url, headers={"Accept-Encoding": "identity"})
    packed = await client.get(FurnitureCatalogView.url, headers={"Accept-Encoding": "gzip"},
                              auto_decompress=False)
    assert plain.status == packed.status == 200
    assert "Content-Encoding" not in plain.headers
    assert packed.headers["Content-Encoding"] == "gzip"
    assert packed.headers["Cache-Control"] == "no-store"
    body = gzip.decompress(await packed.read())
    assert json.loads(body) == json.loads(await plain.read())
    assert json.loads(body)["reference"]["version"] == "2026.12.07.12"


@pytest.mark.asyncio
async def test_read_only_get_and_dev_host_reloads_do_not_start_downloads(tmp_path, monkeypatch):
    hass = catalog_hass(tmp_path)
    service = catalog_api.get_catalog(hass)
    service.store.path.mkdir(parents=True)
    (service.store.path / "settings.json").write_bytes(encode({"automatic": True, "managedBy": "host"}))
    requests = []

    async def download(path, _limit, **_kwargs):
        requests.append(path)
        raise AssertionError("host-managed mode must not make catalog requests")

    async def refresh_body(_request, _limit):
        return b'{"refresh":true}'

    service._get = download
    monkeypatch.setattr(catalog_api, "_bounded_body", refresh_body)
    view = FurnitureCatalogView()

    def request(admin, query):
        return SimpleNamespace(app={KEY_HASS: hass}, content_type="application/json", query=query,
                               get=lambda _: SimpleNamespace(is_admin=admin))

    initial = await view.get(request(False, {"view": "3d"}))
    assert initial.headers["Cache-Control"] == "no-store"
    assert json.loads(initial.body)["status"]["managedBy"] == "host"
    assert (await view.post(request(False, {}))).status == 403
    blocked = await view.post(request(True, {}))
    assert json.loads(blocked.body)["error"] == "catalog_managed_by_host"
    external, files = catalog("2026.12.07.12")
    service.store.import_archive(archive(external, files))
    result = await view.get(request(False, {"status": "1"}))
    assert json.loads(result.body)["reference"]["version"] == "2026.12.07.12"
    assert not requests and service.job is None and service.manual_job is None
    await service.settings(False)
    assert json.loads((service.store.path / "settings.json").read_bytes())["managedBy"] == "host"


@pytest.mark.asyncio
async def test_offline_zip_view_checks_admin_and_preserves_the_active_catalog(tmp_path, monkeypatch):
    hass = catalog_hass(tmp_path)
    service = catalog_api.get_catalog(hass)
    await service.initialize()
    await service.settings(False)
    current, files = catalog("2026.12.07.10")
    package = archive(current, files)
    service.recommendation = pointer(current, package)
    older, _ = catalog("2026.12.07.9")
    old_zip = archive(older, files)
    corrupt = dict(files)
    name = next(iter(corrupt))
    corrupt[name] = bytes([corrupt[name][0] ^ 1]) + corrupt[name][1:]

    async def no_internet(*_args, **_kwargs):
        pytest.fail("A local import must not contact the catalog server")

    async def read_body(request, _limit):
        assert request.get("hass_user").is_admin
        return request.body

    service._get = no_internet
    monkeypatch.setattr(catalog_api, "_bounded_body", read_body)
    view = FurnitureCatalogView()

    def request(body, *, admin=True):
        return SimpleNamespace(app={KEY_HASS: hass}, content_type="application/zip", query={"status": "1"},
                               body=body, get=lambda _: SimpleNamespace(is_admin=admin))

    initial = json.loads((await view.get(request(b"", admin=False))).body)
    assert initial["reference"] is None
    assert initial["status"]["archiveUrl"] == f"{catalog_api.CATALOG_ORIGIN}/v1/packages/{digest(package)}.zip"
    assert (await view.post(request(package, admin=False))).status == 403
    assert service.active is None

    response = await view.post(request(package))
    assert response.status == 200
    installed = json.loads(response.body)
    assert installed["installResult"] == "installed"
    assert installed["reference"] == service.active[0]
    assert installed["automatic"] is False
    assert installed["status"]["recommendationState"] == "current"
    for rejected, error in (
        (b"not a zip", "invalid_package"),
        (archive({**current, "format": 2}, files), "unsupported_format"),
        (archive(current, corrupt), "object_integrity"),
        (old_zip, "catalog_older"),
    ):
        response = await view.post(request(rejected))
        assert response.status == 400
        assert json.loads(response.body)["error"] == error
        assert service.store.active()[0] == installed["reference"]
    old_ref = manifest_ref(older, digest(encode(older)))
    assert not service.store.manifest_path(old_ref["sha256"]).exists()
    service.requested[old_ref["sha256"]] = old_ref
    history = json.loads((await view.post(request(old_zip))).body)
    assert history["installResult"] == "historical"
    assert history["reference"] == installed["reference"]
    assert history["historical"][0]["reference"] == old_ref
    assert history["automatic"] is False and service.job is None and service.manual_job is None

    newer, _ = catalog("2026.12.07.11")
    new_zip = archive(newer, files)
    service.recommendation = pointer(newer, new_zip)
    # A restored plan may reference a catalog newer than the active one.
    new_ref = manifest_ref(newer, digest(encode(newer)))
    service.requested[new_ref["sha256"]] = new_ref
    assert service.snapshot()["status"]["recommendationState"] == "outdated"
    response = await view.post(request(new_zip))
    assert response.status == 200
    updated = json.loads(response.body)
    assert updated["installResult"] == "installed"
    assert updated["reference"] == service.store.active()[0] == new_ref
    assert updated["status"]["recommendationState"] == "current"
    assert updated["automatic"] is False and service.job is None and service.manual_job is None
    service.recommendation = None
    assert service.snapshot()["status"]["archiveUrl"] is None


@pytest.mark.asyncio
async def test_two_admin_post_requests_share_the_running_automatic_latest_check(tmp_path, monkeypatch):
    hass = catalog_hass(tmp_path)
    service = catalog_api.get_catalog(hass)
    await service.initialize()
    installed, files = catalog("2026.12.07.11")
    package = archive(installed, files)
    service.recommendation = pointer(installed, package)
    await service.install(package)
    service.checked_until = 0
    requested = asyncio.Event()
    release = asyncio.Event()
    calls = []

    async def download(path, _limit, **_kwargs):
        calls.append(path)
        requested.set()
        await release.wait()
        return encode(pointer(installed, package)), None

    async def refresh_body(_request, _limit):
        return b'{"refresh":true}'

    service._get = download
    monkeypatch.setattr(catalog_api, "_bounded_body", refresh_body)
    view = FurnitureCatalogView()
    request = SimpleNamespace(app={KEY_HASS: hass}, content_type="application/json",
                              get=lambda _: SimpleNamespace(is_admin=True))
    service.start()
    await asyncio.wait_for(requested.wait(), timeout=2)
    try:
        first, second = await asyncio.wait_for(asyncio.gather(view.post(request), view.post(request)), timeout=2)
    finally:
        release.set()
    assert first.status == second.status == 200 and json.loads(first.body)["status"]["refreshing"]
    assert json.loads(second.body)["status"]["refreshing"]
    await asyncio.wait_for(service.manual_job, timeout=2)
    assert calls == ["latest-material-finishes.json"]
    assert service.snapshot()["status"]["result"] == "unchanged"


def test_pack_validates_objects_and_keeps_last_version_on_corruption(tmp_path):
    store = CatalogStore(tmp_path)
    manifest, files = catalog()
    ref, decoded = store.import_archive(archive(manifest, files))
    assert manifest == decoded and store.active() == (ref, manifest)
    second = copy.deepcopy(manifest)
    second["version"] = "second"
    corrupted = {name: bytes(len(content)) for name, content in files.items()}
    with pytest.raises(CatalogError, match="object_integrity"):
        store.import_archive(archive(second, corrupted))
    assert store.active() == (ref, manifest)
    row = next(row for row in second["objects"].values() if row["kind"] == "glb")
    row["model"]["triangles"] = 9001
    with pytest.raises(CatalogError, match="model_budget"):
        parse_manifest(encode(second))



def test_detailed_manifest_checks_materials_and_rail_references():
    manifest, _ = catalog()
    manifest["features"] = ["material-finishes"]
    item = manifest["items"]["chair"]
    mask = "1" * 64
    manifest["objects"][mask] = {"kind": "png", "bytes": 1}
    item["mask"] = mask
    item["finishes"] = [{"key": "furn.seat", "color": "#223344", "surface": "fabric", "pattern": "linen"}]
    item["stair_variants"] = {"left": "chair", "right": "right", "both": "both", "none": "none"}
    for side in ("right", "both", "none"):
        manifest["items"][side] = {key: value for key, value in item.items() if key != "stair_variants"}
        manifest["items"][side]["hidden"] = True
    assert parse_manifest(encode(manifest)) == manifest
    corrupt = copy.deepcopy(manifest)
    corrupt["items"]["chair"]["finishes"].append({"key": "furn.seat", "color": "#ff0000"})
    with pytest.raises(CatalogError, match="invalid_finishes"):
        parse_manifest(encode(corrupt))
    item["stair_variants"]["right"] = "missing"
    with pytest.raises(CatalogError, match="invalid_stair_variants"):
        parse_manifest(encode(manifest))

def lamp(**fields):
    # The fixture model spans x 0..2, y 0..2 and z 0..1 metres.
    return {"mount": "ceiling", "source": [1, .1, .5], "glow": ["furn.lights"], **fields}


SURFACE = {"center": [1, .1, .5], "half_u": [.5, 0, 0], "half_v": [0, 0, .1]}


@pytest.mark.parametrize("light", [
    lamp(), lamp(mount="wall", axis=[0, -1, .5], beam_deg=80), lamp(emitters=[SURFACE], future_note="ignored"),
])
def test_lamp_description_is_optional_and_read_back(light):
    manifest, _ = catalog()
    assert parse_manifest(encode(manifest)) == manifest
    manifest["items"]["chair"].update(light=light, surface_cm=45.5)
    assert parse_manifest(encode(manifest)) == manifest


@pytest.mark.parametrize("light", [
    None, [], lamp(mount="desk"), lamp(mount=["wall"]), lamp(source=[1, .1]), lamp(source=[1, True, .5]),
    lamp(source=[1, 2.2, .5]), lamp(glow=[]), lamp(glow=["furn.lights", "furn.lights"]), lamp(glow="furn.lights"),
    lamp(axis=[0, 0, 0], beam_deg=80), lamp(axis=[0, -1, 0]), lamp(beam_deg=80),
    lamp(axis=[0, -1, 0], beam_deg=180), lamp(emitters=[]), lamp(emitters=[SURFACE, SURFACE]),
    lamp(emitters=[{**SURFACE, "half_u": [3, 0, 0]}]), lamp(emitters=[{**SURFACE, "half_v": [.1, 0, 0]}]),
    lamp(emitters=[{"center": [1, .1, .5]}]),
])
def test_malformed_lamp_description_rejects_the_catalog(light):
    manifest, _ = catalog()
    manifest["items"]["chair"]["light"] = light
    with pytest.raises(CatalogError, match="invalid_light"):
        parse_manifest(encode(manifest))


@pytest.mark.parametrize("surface", [0, 201, "45", True])
def test_seat_surface_stays_within_the_model(surface):
    manifest, _ = catalog()
    manifest["items"]["chair"]["surface_cm"] = surface
    with pytest.raises(CatalogError, match="invalid_item"):
        parse_manifest(encode(manifest))


def test_house_v2_references_catalog_and_keeps_user_bytes(tmp_path):
    store = CatalogStore(tmp_path / "catalog")
    manifest, files = catalog()
    ref, _ = store.import_archive(archive(manifest, files))
    source = document()
    assert store.for_document(source) == []
    source["payload"]["config"]["spaces"][0]["decor"].append({
        "kind": "furniture", "symbol": "chair", "id": "test-chair", "x": .1, "y": .1, "w": .1, "h": .1,
    })
    path = tmp_path / "plan.zip"
    meta = house_archive.build_archive(path, source, lambda _: (PNG, ".png"), catalog_refs=store.for_document(source))
    assert meta["furniture_catalogs"] == [ref]
    assert path.read_bytes().startswith(canonical_prefix(2))
    restored = house_archive.read_archive(path)
    assert restored.manifest == meta
    assert len(meta["blobs"]) == 1
    with zipfile.ZipFile(path) as output:
        assert set(output.namelist()) == {"mimetype", "manifest.json", "document.json", *meta["blobs"]}


@pytest.mark.asyncio
async def test_first_install_gives_the_whole_package_more_time_than_other_requests(tmp_path, monkeypatch):
    monkeypatch.setattr(catalog_api, "_read_recommendation", lambda: None)
    service = FurnitureCatalog(catalog_hass(tmp_path))
    manifest, files = catalog("2026.12.07.1")
    package = archive(manifest, files)
    metadata = pointer(manifest, package)
    zip_path = f"packages/{metadata['archive']['sha256']}.zip"
    responses = {"latest-material-finishes.json": encode(metadata), zip_path: package}
    timeouts = {}

    class Response:
        status = 200
        headers = {}

        def __init__(self, body):
            self.content_length = len(body)
            self.content = self
            self.body = body

        async def iter_chunked(self, _size):
            yield self.body

        async def __aenter__(self):
            return self

        async def __aexit__(self, *_error):
            return False

    def get(url, *, timeout, **_kwargs):
        path = url.removeprefix(f"{catalog_api.CATALOG_ORIGIN}/v1/")
        timeouts[path] = timeout
        return Response(responses[path])

    monkeypatch.setattr(catalog_api, "async_get_clientsession", lambda _hass: SimpleNamespace(get=get))
    await service.initialize()
    service.start()
    await service.job
    assert service.active[0]["version"] == "2026.12.07.1"
    assert timeouts["latest-material-finishes.json"].total == 40
    # A slow line gets minutes; a stalled one still ends as early as before.
    assert timeouts[zip_path].total == 300
    assert timeouts[zip_path].sock_read == timeouts[zip_path].sock_connect == 40


@pytest.mark.asyncio
async def test_two_viewers_share_initial_zip_and_updates_download_only_new_hashes(tmp_path, monkeypatch):
    # This legacy fixture tests a source without a release recommendation.
    monkeypatch.setattr(catalog_api, "_read_recommendation", lambda: None)
    async def executor(func, *args):
        return await asyncio.to_thread(func, *args)

    hass = SimpleNamespace(config=SimpleNamespace(path=lambda path: str(tmp_path / path)),
                           async_add_executor_job=executor, async_create_task=lambda task, _: asyncio.create_task(task))
    service = FurnitureCatalog(hass)
    manifest, files = catalog("2026.12.07.1")
    package = archive(manifest, files)
    metadata = pointer(manifest, package)
    responses = {"latest.json": encode(metadata), f"packages/{metadata['archive']['sha256']}.zip": package}
    requests = []

    async def download(path, _limit, *, optional=False, **_kwargs):
        requests.append(path)
        if optional and path not in responses:
            return None, None
        return responses[path], "etag"

    service._get = download
    await service.initialize()
    service.start()
    first = service.job
    service.start()
    assert service.job is first
    await first
    assert requests == ["latest-material-finishes.json", "latest.json", f"packages/{metadata['archive']['sha256']}.zip"]
    assert service.active[0]["version"] == "2026.12.07.1"
    assert service.etag_source == "latest.json"
    newer = copy.deepcopy(manifest)
    newer["version"] = "2026.12.07.2"
    newer["features"] = ["material-finishes"]
    new_model = glb(lambda _: None, *(value * 1.1 for value in VERTICES))
    new_hash = digest(new_model)
    row = {"bytes": len(new_model), "kind": "glb", "model": validate_model(new_model).wire()}
    newer["objects"][new_hash] = row
    newer["items"]["new_chair"] = {**newer["items"]["chair"], "model": new_hash, "future_note": "ignored"}
    new_package = archive(newer, {**files, f"objects/{new_hash}.glb": new_model})
    metadata = pointer(newer, new_package)
    responses = {"latest-material-finishes.json": encode(metadata), f"manifests/{metadata['sha256']}.json": encode(newer),
                 f"objects/{new_hash}.glb": new_model}
    requests.clear()
    (service.store.path / "settings.json").write_bytes(
        encode({"automatic": True, "next_check": time() + 3600, "etag": '"legacy"'})
    )
    service = FurnitureCatalog(hass)
    service._get = download
    await service.initialize()
    assert service.active[0]["version"] == "2026.12.07.1"
    service.start()
    assert service.job is not None
    assert service.etag is None
    await service.job
    assert service.active[0]["version"] == "2026.12.07.2"
    assert requests == ["latest-material-finishes.json", f"manifests/{metadata['sha256']}.json", f"objects/{new_hash}.glb"]
    restarted = FurnitureCatalog(hass)
    await restarted.initialize()
    restarted.start()
    assert restarted.job is None and restarted.etag == "etag"
    assert restarted.etag_source == "latest-material-finishes.json"

    await service.settings(False)
    service.checked_until = 0
    service.start()
    assert service.job is None
    restarted = FurnitureCatalog(hass)
    await restarted.initialize()
    assert restarted.active[0] == service.active[0] and not restarted.enabled
