"""The package staging manifest is exact; full clean installs are author smoke."""
import hashlib
import importlib.util
import json
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]

# Run in an isolated interpreter, outside the source checkout. The same probe
# can point at a real installed wheel (passing the extra no-HA assertion).
CORE_IMPORT_PROBE = r"""
import importlib
import importlib.util
import json
import os
import sys
from pathlib import Path

package_parent = Path(sys.argv[1]).resolve()
sys.path.insert(0, str(package_parent))
if "--no-ha" in sys.argv:
    assert importlib.util.find_spec("homeassistant") is None
manifest = json.loads((package_parent / "houseplan_core/distribution.json").read_text())
modules = set()
for relative in manifest["sources_sha256"]:
    parts = Path(relative).with_suffix("").parts
    modules.add(".".join(("houseplan_core", *(parts[:-1] if parts[-1] == "__init__" else parts))))

def read_only_imports(event, args):
    if event == "import" and args[0].partition(".")[0] in {"homeassistant", "custom_components"}:
        raise RuntimeError("core import crossed into HA")
    if event == "open" and args[2] & (os.O_WRONLY | os.O_RDWR | os.O_CREAT | os.O_TRUNC | os.O_APPEND):
        raise RuntimeError("core import attempted a file write")
    if event.startswith(("socket.", "subprocess.")) or event in {
        "os.mkdir", "os.remove", "os.rename", "os.rmdir", "os.link",
        "os.symlink", "os.chmod", "os.truncate", "os.utime", "os.system",
    }:
        raise RuntimeError(f"core import attempted an external effect: {event}")

sys.addaudithook(read_only_imports)
for module in sorted(modules):
    imported = importlib.import_module(module)
    assert Path(imported.__file__).resolve().is_relative_to(package_parent)
assert not any(name.partition(".")[0] in {"homeassistant", "custom_components"} for name in sys.modules)
print(f"{len(modules)} core modules imported without external effects")
"""


def test_distribution_stages_the_canonical_tree_and_real_version(tmp_path):
    spec = importlib.util.spec_from_file_location("build_core_package", ROOT / "tools/build_core_package.py")
    builder = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(builder)
    version, manifest = builder.stage(tmp_path)
    package = tmp_path / "src/houseplan_core"
    owners = ROOT / "custom_components/houseplan/core"
    assert set(manifest) == {path.relative_to(owners).as_posix() for path in owners.rglob("*.py")}
    for name, digest in manifest.items():
        assert (package / name).read_bytes() == (owners / name).read_bytes()
        assert hashlib.sha256((package / name).read_bytes()).hexdigest() == digest
    metadata = json.loads((package / "distribution.json").read_text())
    assert metadata["product_version"] == json.loads((ROOT / "package.json").read_text())["version"]
    assert version == metadata["version"] == str(builder.Version(metadata["product_version"]))
    assert "requires-python = \">=3.14\"" in (tmp_path / "pyproject.toml").read_text()
    assert (tmp_path / "LICENSE").read_bytes() == (ROOT / "LICENSE").read_bytes()
    # Frozen producer bytes are required by default installed conformance,
    # and must survive both the wheel and sdist staging paths.
    fixtures = ROOT / "demo/fixtures/core-compatibility"
    assert (package / "compatibility_fixtures/provenance.json").read_bytes() == (
        fixtures / "provenance.json").read_bytes()
    for archive in fixtures.glob("*/*.zip"):
        assert (package / "compatibility_fixtures" / archive.relative_to(fixtures)).read_bytes() == archive.read_bytes()


def test_distribution_imports_all_modules_without_ha_or_external_effects(tmp_path):
    spec = importlib.util.spec_from_file_location("build_core_package", ROOT / "tools/build_core_package.py")
    builder = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(builder)
    builder.stage(tmp_path)
    subprocess.run(
        [sys.executable, "-I", "-B", "-c", CORE_IMPORT_PROBE, str(tmp_path / "src")],
        check=True,
        cwd=tmp_path,
        capture_output=True,
        text=True,
        timeout=30,
    )


def _host_api(readme: str) -> list[tuple[str, str]]:
    """The one list: the first table under "Host API names" of the shipped README."""
    table = readme.split("\n## Host API names\n", 1)[1].split("\n#", 1)[0]
    rows = [line.split("|")[1:3] for line in table.splitlines() if line.startswith("| `")]
    return [(re.findall(r"`([^`]+)`", module)[0], name)
            for module, names in rows for name in re.findall(r"`([^`]+)`", names)]


# The same installed package, in one isolated interpreter without HA. The
# archive is what core 1.86.1 wrote: a model 11 graph on a 5 cm grid.
HOST_API_PROBE = r"""
import copy
import importlib
import json
import sys
import zipfile
from pathlib import Path

sys.path.insert(0, sys.argv[1])
missing = [f"{module}.{name}" for module, name in json.loads(sys.argv[2])
           if not hasattr(importlib.import_module("houseplan_core." + module), name)]
assert not missing, missing

from houseplan_core.pair_admission import admit_pair
from houseplan_core.plan_format import ObsoletePlanFormat

archive = Path(sys.argv[1], "houseplan_core/compatibility_fixtures/v1.86.1/full-backup.zip")
document = json.loads(zipfile.ZipFile(archive).read("document.json"))
config = {**document["payload"]["config"], "model_version": document["model_version"]}
layout = document["payload"]["layout"]
source = copy.deepcopy((config, layout))
converted, positions = admit_pair(config, layout)
assert (config, layout) == source
assert [(s["coordinate_version"], s["cell_cm"]) for s in converted["spaces"]] == [(1, 1), (1, 1)]
assert positions == {"rl_room0": {"s": "floor0", "x": 1, "y": 1.5, "k": 1.2},
                     "synthetic_marker": {"s": "floor0", "x": 2, "y": 3}}
assert admit_pair(converted, positions) == (converted, positions)
try:
    admit_pair({**config, "model_version": 10}, layout)
except ObsoletePlanFormat as error:
    assert error.code == "obsolete_plan_format"
else:
    raise AssertionError("a pre-graph project was accepted")
assert not any(name.partition(".")[0] in {"homeassistant", "custom_components"} for name in sys.modules)
"""


def test_every_documented_host_api_name_exists_in_the_package(tmp_path):
    spec = importlib.util.spec_from_file_location("build_core_package", ROOT / "tools/build_core_package.py")
    builder = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(builder)
    builder.stage(tmp_path)
    listed = _host_api((tmp_path / "README.md").read_text(encoding="utf-8"))
    assert len(listed) == len(set(listed))
    # The conversion and the image reader are what the second host waits for (#1987).
    assert {("pair_admission", "admit_pair"), ("backup_archive", "source_image")} <= set(listed)
    assert not [name for _, name in listed if name.startswith("_")]
    result = subprocess.run(
        [sys.executable, "-I", "-B", "-c", HOST_API_PROBE, str(tmp_path / "src"), json.dumps(listed)],
        cwd=tmp_path, capture_output=True, text=True, timeout=60, check=False,
    )
    assert result.returncode == 0, result.stderr
