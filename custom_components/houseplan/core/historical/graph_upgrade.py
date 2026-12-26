"""Rebuild a pre-graph model (below 11) as the exact structural graph."""
from __future__ import annotations

from typing import Any

from ..plan_graph_exact import GraphError
from ..wall_segment_model import _migrate_room_drafts_to_partitions
from .plan_graph_migration import migrate_graph_space


def upgrade_graph_config(out: dict[str, Any], model: int) -> None:
    """Upgrade the caller's detached copy in place, one floor at a time."""
    converted = []
    for space in out.get("spaces", []):
        if "plan_graph" in space:
            raise GraphError("mixed_plan_models")
        _migrate_room_drafts_to_partitions(space)
        result = migrate_graph_space(space, {"cell_cm": space.get("cell_cm", out.get("settings", {}).get("cell_cm", 5)), "source_model_version": model})
        converted.append(result["space"])
    out["spaces"] = converted
    out["model_version"] = 11
