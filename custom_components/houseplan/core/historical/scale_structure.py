"""One-off centimetre conversion of an already decoded model11 floor (#1842)."""
from __future__ import annotations

import math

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
from ..validation import opening_fits_host_interval


def _fit_source_rounding(length: float, span: float, along: float) -> float:
    # Correct only overhang already accepted in the source coordinates. Scaling it
    # would otherwise turn valid rounding into an invalid stored opening.
    available = 2 * min(along, span - along)
    if available < length and opening_fits_host_interval(length, span, along):
        return available
    return length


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
    continuity = None
    for opening in candidate.get("openings", []):
        length = opening["length"]
        opening["length"] = scaled(length)
        host = opening.get("host")
        if not host:
            opening["x"], opening["y"] = scaled(opening["x"]), scaled(opening["y"])
        elif factor > 1:
            if continuity is None:
                continuity = GraphHostContinuity(space)
            if (interval := continuity.interval(host)) is not None:
                _, span, along = interval
                opening["length"] = scaled(_fit_source_rounding(length, span, along))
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
