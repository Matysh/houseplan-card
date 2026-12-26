"""#1794: what the server does today with an unknown `finish` on a wall.
python server.py <checkout>   (needs voluptuous only)"""
import copy
import sys
import types
from pathlib import Path

root = Path(sys.argv[1] if len(sys.argv) > 1 else ".").resolve() / "custom_components" / "houseplan"
package = types.ModuleType("houseplan")
package.__path__ = [str(root)]
sys.modules["houseplan"] = package
from houseplan.core.graph_host_continuity import GraphHostContinuity  # noqa: E402
from houseplan.core.import_export import _project_plan_only_space  # noqa: E402
from houseplan.core.plan_graph import project_graph_space, validate_graph  # noqa: E402
from houseplan.core.space_copy import space_copy_candidate  # noqa: E402

FINISH = {"left": "green", "right": "white"}


def plan(second):
    graph = {"version": 1, "rooms": [], "dependencies": [],
             "nodes": [{"id": n, "p": ["l", x, "0"]} for n, x in (("a", "0"), ("b", "40"), ("c", "80"))],
             "edges": [{"id": "p1", "kind": "partition", "from": "a", "to": "b", "cm": 10, "props": {"finish": FINISH, "height_cm": 200}},
                       {"id": "p2", "kind": "partition", "from": "b", "to": "c", "cm": 10, "props": {"finish": second, "height_cm": 200}}]}
    door = {"id": "d", "type": "door", "length": 18 / 240, "x": 0, "y": 0, "angle": 0,
            "host": {"kind": "partition", "id": "p1", "tq": ["9", "10"], "t": .9}}
    return project_graph_space({"id": "f", "title": "F", "view_box": [0, 0, 1, 1], "rooms": [], "openings": [door]}, graph)["space"]


space = plan(FINISH)
validate_graph(space["plan_graph"])
print("граф с отделкой принят проверкой")
kept = [e.get("props") for e in _project_plan_only_space(copy.deepcopy(space))["plan_graph"]["edges"]]
print("экспорт «только план»:", kept)
config = {"model_version": 11, "spaces": [space], "markers": [], "settings": {}}
copied = space_copy_candidate(config, "f", "Copy", "seed1")["spaces"][1]["plan_graph"]["edges"]
print("копия пространства:", [e["props"] for e in copied])
for name, second in (("одинаковая", FINISH), ("разная", {"left": "tile", "right": "white"})):
    members, span, along = GraphHostContinuity(plan(second)).interval(plan(second)["openings"][0]["host"])
    left, right = along - 18 / 480, along + 18 / 480
    fits = left >= -1e-9 and right <= span + 1e-9
    print(f"дверь через стык, отделка {name}: несущих частей {len(members)}, дверь помещается: {fits}")
