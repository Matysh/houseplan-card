"""Keep finishes on the physical sides of an oriented carrier."""

from __future__ import annotations

_REVERSE = {"left": "right", "right": "left", "start": "end", "end": "start", "top": "top"}


def reverse_wall_finish(finish: dict) -> dict:
    return {_REVERSE[face]: value for face, value in finish.items()}


def same_finish_through(first: dict, second: dict, *, reverse: bool) -> bool:
    if reverse:
        second = reverse_wall_finish(second)
    return all(first.get(face) == second.get(face) for face in ("left", "right", "top"))


def set_finish(record: dict, finish: dict) -> None:
    if finish:
        record["finish"] = finish
    else:
        record.pop("finish", None)


def split_wall_finish(first: dict, second: dict) -> None:
    for edge, seam in ((first, "end"), (second, "start")):
        props = edge.get("props")
        if not props or "finish" not in props:
            continue
        finish = {key: value for key, value in props["finish"].items() if key != seam}
        set_finish(props, finish)
        if not props:
            edge.pop("props")


def joined_wall_finish(kept: dict, removed: dict, *, starts_at_seam: bool, reverse: bool, take_removed: bool = False) -> dict:
    other = reverse_wall_finish(removed) if reverse else removed
    outer = "start" if starts_at_seam else "end"
    joined = {key: value for key, value in kept.items() if key != outer}
    if take_removed:
        for face in ("left", "right", "top"):
            if face in other:
                joined[face] = other[face]
            else:
                joined.pop(face, None)
    if outer in other:
        joined[outer] = other[outer]
    return joined


def graph_wall_continues(first: dict, second: dict, node: str) -> bool:
    a, b = first.get("props", {}), second.get("props", {})
    return (
        {key: value for key, value in a.items() if key != "finish"} ==
        {key: value for key, value in b.items() if key != "finish"}
        and same_finish_through(a.get("finish", {}), b.get("finish", {}),
                                reverse=(first["from"] == node) == (second["from"] == node))
    )
