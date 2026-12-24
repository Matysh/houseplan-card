"""The boundary of core/historical/: who may enter it, and when (#1864)."""
from __future__ import annotations

import ast
import json
import subprocess
import sys
from copy import deepcopy
from pathlib import Path

import historical_home as home
import pytest

from custom_components.houseplan.core.historical import config_migrations as decoder
from custom_components.houseplan.core.pair_admission import admit_pair
from custom_components.houseplan.core.plan_format import (
    canonical_config,
    decode_pair,
    has_historical_fields,
    is_current_pair,
)

INTEGRATION = Path(__file__).resolve().parents[1] / "custom_components/houseplan"
MODULES = {"__init__", "config_migrations", "geometry_migration", "graph_upgrade", "plan_graph_migration",
           "scale_extras", "scale_migration", "scale_structure"}
# Old import names kept for third-party code. Nothing in the product uses them.
COMPATIBILITY_NAMES = {"config_migrations.py", "geometry_migration.py", "plan_graph_migration.py"}
# Every door: file, function, and what it is for. A new one is a decision.
ENTRANCES = {
    ("core/plan_format.py", "decode_pair"),  # Store load and portable parsing
    ("core/plan_format.py", "canonical_config"),  # a stale client writes a retired spelling
    ("core/pair_admission.py", "admit_pair"),  # import and home transfer
    ("core/graph_write.py", "normalize_graph_config"),  # a model below 11
    ("core/import_export.py", "create_migration_source_export"),  # the retained original
    ("core/plan_commands.py", "geometry_repair"),  # manual repair of old proportions
    ("store.py", "_async_convert_pair"),  # centimetres at setup
}


def _names(node: ast.AST) -> list[str]:
    if isinstance(node, ast.ImportFrom):
        base = node.module or ""
        return [base, *(f"{base}.{alias.name}" for alias in node.names)]
    return [alias.name for alias in node.names] if isinstance(node, ast.Import) else []


def _historical_imports(path: Path) -> set[str]:
    """Functions of one file that import the package; "" is module level."""
    found: set[str] = set()

    def visit(node: ast.AST, owner: str) -> None:
        for child in ast.iter_child_nodes(node):
            if any("historical" in name.split(".") for name in _names(child)):
                found.add(owner)
            inner = isinstance(child, (ast.FunctionDef, ast.AsyncFunctionDef))
            visit(child, child.name if inner and not owner else owner)

    visit(ast.parse(path.read_text(encoding="utf-8")), "")
    return found


def test_the_package_holds_every_decoder_and_only_named_doors_open_it():
    assert {path.stem for path in (INTEGRATION / "core/historical").glob("*.py")} == MODULES
    doors, wrappers = set(), set()
    for path in sorted(INTEGRATION.rglob("*.py")):
        name = path.relative_to(INTEGRATION).as_posix()
        if name.startswith("core/historical/"):
            continue
        for owner in _historical_imports(path):
            if name in COMPATIBILITY_NAMES:
                wrappers.add(name)
            else:
                assert owner, f"{name} loads a historical decoder for every plan"
                doors.add((name, owner))
    assert doors == ENTRANCES
    assert wrappers == COMPATIBILITY_NAMES


def test_product_code_does_not_use_the_compatibility_names():
    old = {name.removesuffix(".py") for name in COMPATIBILITY_NAMES}
    for path in INTEGRATION.rglob("*.py"):
        name = path.relative_to(INTEGRATION).as_posix()
        if name in COMPATIBILITY_NAMES or name.startswith("core/historical/"):
            continue
        for node in ast.walk(ast.parse(path.read_text(encoding="utf-8"))):
            for imported in _names(node):
                parts = imported.split(".")
                assert "historical" in parts or old.isdisjoint(parts), f"{name}: {imported}"


def test_a_clean_process_handles_a_current_home_without_loading_history(tmp_path):
    """Import order cannot hide a dependency here: nothing else has run."""
    script = f"""
import json, sys, types
from pathlib import Path
sys.path[:0] = [{str(INTEGRATION.parents[1])!r}, {str(Path(__file__).parent)!r}]
import historical_home as home
from custom_components.houseplan.core import import_export, house_document, plan_commands, validation
from custom_components.houseplan.core.graph_write import normalize_graph_config
from custom_components.houseplan.core.pair_admission import admit_pair
from custom_components.houseplan.core.plan_format import canonical_config, decode_pair
config, layout = home.pair(home.CURRENT)
assert decode_pair(config, layout).config is config and canonical_config(config) is config
admit_pair(config, layout); normalize_graph_config(config); normalize_graph_config({{"spaces": []}})
identity = types.SimpleNamespace(instance_id="x", integration_version="1")
document, _ = import_export.create_export(identity, {{"config": config}}, {{"layout": layout}}, kind="full",
    space_id=None, card_version="1", config_root=Path({str(tmp_path)!r}))
import_export.parse_document(json.dumps(document).encode())
loaded = [name for name in sys.modules if "houseplan.core.historical" in name]
assert not loaded, loaded
admit_pair(*home.pair("v2.1.3"))
assert any("houseplan.core.historical" in name for name in sys.modules)
"""
    subprocess.run([sys.executable, "-c", script], check=True, timeout=60)


@pytest.mark.parametrize("tag", home.STORES)
def test_recognition_follows_the_document_and_not_the_release_number(tag):
    config, layout = home.pair(tag)
    assert is_current_pair(config, layout) is (tag == home.CURRENT)
    upgraded = admit_pair(config, layout)
    assert is_current_pair(*upgraded)
    assert admit_pair(*upgraded) == upgraded


@pytest.mark.parametrize("change", [
    lambda c, p: None, lambda c, p: c["spaces"][1].update(room_drafts=[]), lambda c, p: c["spaces"][1].pop("cell_cm"),
    lambda c, p: (c.update(spaces=[]), p.clear()), lambda c, p: (c.clear(), p.clear(), c.update(spaces=[])),
    lambda c, p: c["spaces"].append(deepcopy(c["spaces"][0])), lambda c, p: p["lamp"].update(x=float("nan")),
    lambda c, p: p["lamp"].update(x="1"), lambda c, p: p["lamp"].pop("y"), lambda c, p: c.update(spaces=[]),
    lambda c, p: c["spaces"][0]["rooms"][0]["poly"][0].__setitem__(0, .9),
    lambda c, p: c["spaces"][0]["wall_segments"].pop(), lambda c, p: c["spaces"][0].update(plan_graph={}),
    lambda c, p: c["markers"][0].update(radar={"version": 1, "sources": "broken"}),
    lambda c, p: c["markers"][0].update(vacuum={"map_routes": [{"id": "a"}]}),
    lambda c, p: c["markers"][0].update(size=100), lambda c, p: c["spaces"][0].update(junk="x" * 3_000_000),
], ids=["whole", "empty-drafts", "no-shadow", "empty", "fresh-install", "same-floor-twice", "nan", "text-position",
        "half-position", "lost-floors", "moved-corner", "lost-wall", "lost-graph", "radar", "robot", "schema", "huge"])
def test_current_proof_equals_the_historical_one(change):
    """The short way must admit, normalise and refuse exactly what the long way does."""
    from custom_components.houseplan.core.historical.scale_migration import (
        normalize_pair,
    )

    def outcome(route):
        config, layout = deepcopy(home.pair(home.CURRENT))
        change(config, layout)
        try:
            return route(config, layout)
        except ValueError:
            return "refused"

    assert outcome(admit_pair) == outcome(normalize_pair)


def _with(change) -> dict:
    config = deepcopy(home.pair(home.CURRENT)[0])
    change(config)
    return config


RETIRED = {
    "display-ripple": lambda c: c["markers"][0].update(display="ripple"),
    "vacuum-trail": lambda c: c["markers"][0].update(vacuum={"trail": False}),
    "derived-segments": lambda c: c["spaces"][0].update(segments=[]),
    "plan-scale": lambda c: c["spaces"][0].update(plan_scale=2),
    "space-glow": lambda c: c["spaces"][0]["settings"].update(fill_mode="glow"),
    "room-glow": lambda c: c["spaces"][0]["rooms"][0].update(settings={"fill_mode": "glow"}),
    "decor-width": lambda c: c["spaces"][0]["decor"][0].update(width=2),
    "decor-text-size": lambda c: c["spaces"][0]["decor"][1].update(size="m"),
    "weather-option": lambda c: c["settings"].update(weather_entity=None),
    "seeded-show-all": lambda c: c["settings"].update(filter_seeded=True, show_all=True),
    "square-canvas": lambda c: c["spaces"][0].update(aspect=2),
}


@pytest.mark.parametrize("step", RETIRED)
def test_every_decoder_step_is_recognised(step):
    config, layout = _with(RETIRED[step]), home.pair(home.CURRENT)[1]
    assert has_historical_fields(config) and not is_current_pair(config, layout)
    assert step in decode_pair(config, layout).steps
    if step != "square-canvas":  # needs positions too, so the config-only door leaves it
        assert not has_historical_fields(canonical_config(config))


def test_no_decoder_step_is_missing_from_the_list_above():
    source = ast.parse(Path(decoder.__file__).read_text(encoding="utf-8"))
    steps = {node.value.elts[0].value for node in ast.walk(source)
             if isinstance(node, ast.Yield) and isinstance(node.value, ast.Tuple)}
    steps |= {node.args[0].value for node in ast.walk(source) if isinstance(node, ast.Call)
              and isinstance(node.func, ast.Attribute) and node.func.attr == "append"
              and isinstance(node.args[0], ast.Constant)}
    assert steps == set(RETIRED)


@pytest.mark.parametrize("change", [
    lambda c: c.update(model_version=10), lambda c: c.pop("model_version"), lambda c: c.update(model_version=True),
    lambda c: c.update(model_version=12), lambda c: c["spaces"][1].pop("coordinate_version"),
    lambda c: c["spaces"][1].update(coordinate_version=2), lambda c: c["spaces"][1].update(cell_cm=5),
    lambda c: c.update(spaces=[]), lambda c: c.update(spaces=None)],
    ids=["old-model", "no-model", "bool-model", "newer-model", "one-old-floor", "newer-floor", "wrong-scale",
         "positions-without-floors", "damaged"])
def test_a_doubtful_document_is_never_taken_as_current(change):
    assert not is_current_pair(_with(change), home.pair(home.CURRENT)[1])


def test_a_new_installation_is_current_before_its_first_floor():
    from custom_components.houseplan.core.constants import DEFAULT_CONFIG

    assert is_current_pair(DEFAULT_CONFIG, {}) and decode_pair(DEFAULT_CONFIG, {}).config is DEFAULT_CONFIG


def test_unrepresentable_old_value_stays_on_the_historical_side():
    config, layout = _with(lambda c: c["spaces"][0]["decor"][0].update(width=10_000)), {}
    decoded = decode_pair(config, layout)
    assert decoded.config is config and decoded.steps == ()
    assert has_historical_fields(config)


def test_every_frozen_file_is_the_recorded_one():
    import hashlib

    provenance = json.loads((home.FIXTURES / "provenance.json").read_text(encoding="utf-8"))
    recorded = {item["path"]: item for item in provenance["files"]}
    present = {path.relative_to(home.FIXTURES).as_posix(): path for path in home.FIXTURES.rglob("*")
               if path.is_file() and path.name not in ("provenance.json", "README.md")}
    assert present.keys() == recorded.keys()
    for name, path in present.items():
        assert hashlib.sha256(path.read_bytes()).hexdigest() == recorded[name]["sha256"], name
        assert len(recorded[name]["producerCommit"]) == 40 and recorded[name]["producerTag"] == name.split("/")[0]
