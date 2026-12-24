"""Compatibility name for a historical decoder (#1864); product code does not import it."""
import sys

from .core.historical import config_migrations as _core
from .core.historical.config_migrations import (
    _GRID_PITCH as _GRID_PITCH,
)
from .core.historical.config_migrations import (
    MAX_CONFIG_TEXT as MAX_CONFIG_TEXT,
)
from .core.historical.config_migrations import (
    PLAN_MODEL_VERSION as PLAN_MODEL_VERSION,
)
from .core.historical.config_migrations import (
    Any as Any,
)
from .core.historical.config_migrations import (
    MigratedPair as MigratedPair,
)
from .core.historical.config_migrations import (
    _number as _number,
)
from .core.historical.config_migrations import (
    _scalars_v1 as _scalars_v1,
)
from .core.historical.config_migrations import (
    canonical_config as canonical_config,
)
from .core.historical.config_migrations import (
    deepcopy as deepcopy,
)
from .core.historical.config_migrations import (
    math as math,
)
from .core.historical.config_migrations import (
    migrate_config as migrate_config,
)
from .core.historical.config_migrations import (
    migrate_layout as migrate_layout,
)
from .core.historical.config_migrations import (
    migrate_pair as migrate_pair,
)
from .core.historical.config_migrations import (
    migration_version as migration_version,
)
from .core.historical.config_migrations import (
    pending_from_config as pending_from_config,
)

sys.modules[__name__] = _core
