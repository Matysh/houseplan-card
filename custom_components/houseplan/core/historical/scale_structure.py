"""One-off centimetre conversion of an already decoded model11 floor (#1842)."""
from __future__ import annotations

import math
from dataclasses import dataclass

from ..constants import CANVAS_LIMIT
from ..graph_host_continuity import GraphHostContinuity
from ..plan_graph import project_graph_space, verify_projection
from ..plan_graph_exact import (
    ExactPoint,
    GraphError,
    decode_point,
    encode_point,
    parse_decimal,
)
from ..validation import opening_fits_host_interval, opening_host_intervals_overlap


@dataclass(frozen=True)
class _OpeningInterval:
    index: int
    length: float
    along: float

    @property
    def start(self) -> float:
        return self.along - self.length / 2

    @property
    def end(self) -> float:
        return self.along + self.length / 2


def _fit_source_rounding(span: float, intervals: list[_OpeningInterval]) -> dict[int, float]:
    # Correct only overhang already accepted in the source coordinates.
    # A rejected run is left for the usual validation to diagnose.
    limits = {}
    previous = None
    for interval in sorted(intervals, key=lambda item: item.start):
        if not opening_fits_host_interval(interval.length, span, interval.along):
            return {}
        limits[interval.index] = min(interval.length, 2 * min(interval.along, span - interval.along))
        if previous is not None and previous.end > interval.start:
            excess = previous.end - interval.start
            if (opening_host_intervals_overlap(interval.start, interval.end, previous.start, previous.end)
                    or excess >= min(previous.length, interval.length)):
                return {}
            # Take half the overlap off each adjacent end while the centres
            # stay fixed. Multiple contacts use the strictest width cap.
            for item in (previous, interval):
                limits[item.index] = min(limits[item.index], item.length - excess)
        if previous is None or interval.end > previous.end:
            previous = interval
    return limits


def _opening_length_limits(space: dict) -> dict[int, float]:
    runs: dict[tuple, tuple[float, list[_OpeningInterval]]] = {}
    continuity = None
    for index, opening in enumerate(space.get("openings", [])):
        length, host = opening["length"], opening.get("host")
        if not host or type(length) not in (int, float) or not 0 < length <= CANVAS_LIMIT:
            continue
        if continuity is None:
            continuity = GraphHostContinuity(space)
        if (run := continuity.interval(host)) is not None:
            identity, span, along = run
            runs.setdefault(identity, (span, []))[1].append(_OpeningInterval(index, length, along))
    limits = {}
    for span, intervals in runs.values():
        limits.update(_fit_source_rounding(span, intervals))
    return limits


def scale_structure(space: dict, factor: float) -> None:
    """Scale a detached candidate after normalize_graph_config, before cell_cm changes.

    Legacy contour extraction, drafts and virtual spans need their *original*
    physical tolerance. Never run that decoder on a graph's float projections.
    Only the caller owns the coordinate version, cell size and label layout.
    """
    if type(factor) not in (int, float) or not 0.1 <= factor <= 1000:
        raise GraphError("cell_scale_range")
    if "plan_graph" not in space or space.get("room_drafts") or "open_spans" in space:
        raise GraphError("undecoded_structure")
    verify_projection(space)
    if factor == 1:
        return

    # Uniform scaling preserves edge incidence, dependency parameters and
    # orientation. In particular, two coincident nodes need not share an ID.
    graph = space["plan_graph"]
    ratio = parse_decimal(factor)
    nodes = []
    for node in graph["nodes"]:
        p = decode_point(node["p"])
        nodes.append({**node, "p": encode_point(ExactPoint(p.x * ratio, p.y * ratio))})

    def scaled(value: float) -> float:
        if type(value) not in (int, float) or not -CANVAS_LIMIT <= value <= CANVAS_LIMIT:
            raise GraphError("coordinate_range")
        result = value * factor
        if not math.isfinite(result) or abs(result) > CANVAS_LIMIT or (value and not result):
            raise GraphError("coordinate_range")
        return result

    # Project once from the exact nodes. This also remakes compatibility
    # wall keys and derives hosted centres from the same edge and exact tq.
    base = {"rooms": space.get("rooms", [])}
    if "openings" in space:
        base["openings"] = space["openings"]
    candidate = project_graph_space(base, {**graph, "nodes": nodes})["space"]
    limits = _opening_length_limits(space) if factor > 1 else {}
    for index, opening in enumerate(candidate.get("openings", [])):
        opening["length"] = scaled(limits.get(index, opening["length"]))
        if not opening.get("host"):
            opening["x"], opening["y"] = scaled(opening["x"]), scaled(opening["y"])
    if "wall_columns" in space:
        candidate["wall_columns"] = [
            {**column, "center": [scaled(value) for value in column["center"]]}
            for column in space["wall_columns"]
        ]
    if "roof_windows" in space:
        candidate["roof_windows"] = [
            {**window, **{key: scaled(window[key]) for key in ("x", "y", "width", "height")}}
            for window in space["roof_windows"]
        ]
    verify_projection(candidate)
    space.update(candidate)
