"""Read the old position frame for recovery exports and retained commands."""
from __future__ import annotations

from typing import Any


def transform_for(aspect: float) -> tuple[float, float, float, float]:
    """(dx, dy, kx, ky) that map old normalised coordinates onto the square.

    x' = dx + x * kx, y' = dy + y * ky. Lengths along an axis scale by that
    axis's factor; both are the same uniform scale in RENDER units, which is
    why angles are preserved.
    """
    a = float(aspect)
    if not a or a <= 0:
        a = 1.0
    k = min(1.0, a)          # how much the old box shrinks inside the square
    kx = k                   # x was normalised by the width
    ky = k / a               # y was normalised by the height (= width / aspect)
    return (1.0 - kx) / 2, (1.0 - ky) / 2, kx, ky

def pending_from_config(config: dict[str, Any] | None) -> dict[str, float]:
    """{space_id: old aspect} for every space still carrying one.

    This is the migration INTENT. The two stores are written independently and
    either write can fail, so the intent has to survive on its own: it is saved
    into the layout store BEFORE anything changes (HP-1490-01), and cleared by
    the same write that stores the migrated layout. A crash between the writes
    leaves the intent behind, and the next start finishes the missing half —
    each half is idempotent because its trigger (`aspect` in the config, the
    saved intent for the layout) travels with that half's own write.
    """
    out: dict[str, float] = {}
    for space in (config or {}).get("spaces") or []:
        if "aspect" not in space:
            continue
        try:
            out[str(space.get("id"))] = float(space.get("aspect") or 1) or 1.0
        except (TypeError, ValueError):
            out[str(space.get("id"))] = 1.0
    return out


def migrate_layout(layout: dict[str, Any] | None, pending: dict[str, float]) -> bool:
    """The layout half: marker and label positions of the spaces in `pending`."""
    changed = False
    for pos in (layout or {}).values():
        if not isinstance(pos, dict) or str(pos.get("s")) not in pending:
            continue
        dx, dy, kx, ky = transform_for(pending[str(pos.get("s"))])
        if pos.get("x") is not None:
            pos["x"] = dx + float(pos["x"]) * kx
        if pos.get("y") is not None:
            pos["y"] = dy + float(pos["y"]) * ky
        changed = True
    return changed
