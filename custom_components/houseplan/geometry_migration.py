"""Compatibility name for a historical decoder (#1864); product code does not import it."""
import sys

from .core.historical import geometry_migration as _core
from .core.historical.geometry_migration import (
    Any as Any,
)
from .core.historical.geometry_migration import (
    migrate_layout as migrate_layout,
)
from .core.historical.geometry_migration import (
    pending_from_config as pending_from_config,
)
from .core.historical.geometry_migration import (
    transform_for as transform_for,
)

sys.modules[__name__] = _core
