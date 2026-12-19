"""Physical units of stored geometry, independent of editor and display settings."""
from __future__ import annotations

from typing import Any

COORDINATE_VERSION = 1


def coordinate_cm(space: dict[str, Any], *, legacy_default: float = 5) -> Any:
    """Centimetres per 1/240 canvas unit; preserve legacy precision and validation."""
    if space.get("coordinate_version") == COORDINATE_VERSION:
        return 1
    return space.get("cell_cm", legacy_default)
