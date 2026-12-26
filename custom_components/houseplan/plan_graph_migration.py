"""Compatibility name for a historical decoder (#1864); product code does not import it."""
import sys

from .core.historical import plan_graph_migration as _core
from .core.historical.plan_graph_migration import (
    LATTICE_NOISE_STEPS as LATTICE_NOISE_STEPS,
)
from .core.historical.plan_graph_migration import (
    MAX_EDGES as MAX_EDGES,
)
from .core.historical.plan_graph_migration import (
    GraphError as GraphError,
)
from .core.historical.plan_graph_migration import (
    P as P,
)
from .core.historical.plan_graph_migration import (
    Q as Q,
)
from .core.historical.plan_graph_migration import (
    _angle_matches as _angle_matches,
)
from .core.historical.plan_graph_migration import (
    _collect as _collect,
)
from .core.historical.plan_graph_migration import (
    _hash as _hash,
)
from .core.historical.plan_graph_migration import (
    _json as _json,
)
from .core.historical.plan_graph_migration import (
    _key as _key,
)
from .core.historical.plan_graph_migration import (
    _legacy_thickness_at as _legacy_thickness_at,
)
from .core.historical.plan_graph_migration import (
    _near as _near,
)
from .core.historical.plan_graph_migration import (
    _pk as _pk,
)
from .core.historical.plan_graph_migration import (
    _poly as _poly,
)
from .core.historical.plan_graph_migration import (
    _ref as _ref,
)
from .core.historical.plan_graph_migration import (
    _shared_boundaries as _shared_boundaries,
)
from .core.historical.plan_graph_migration import (
    _stored_wall_contact as _stored_wall_contact,
)
from .core.historical.plan_graph_migration import (
    _Tree as _Tree,
)
from .core.historical.plan_graph_migration import (
    _wall_key as _wall_key,
)
from .core.historical.plan_graph_migration import (
    _xy as _xy,
)
from .core.historical.plan_graph_migration import (
    base64 as base64,
)
from .core.historical.plan_graph_migration import (
    copy as copy,
)
from .core.historical.plan_graph_migration import (
    decimal as decimal,
)
from .core.historical.plan_graph_migration import (
    decode_point as decode_point,
)
from .core.historical.plan_graph_migration import (
    decode_rational as decode_rational,
)
from .core.historical.plan_graph_migration import (
    encode_point as encode_point,
)
from .core.historical.plan_graph_migration import (
    encode_rational as encode_rational,
)
from .core.historical.plan_graph_migration import (
    graph_split_id as graph_split_id,
)
from .core.historical.plan_graph_migration import (
    hashlib as hashlib,
)
from .core.historical.plan_graph_migration import (
    intersection as intersection,
)
from .core.historical.plan_graph_migration import (
    json as json,
)
from .core.historical.plan_graph_migration import (
    legacy_wall_segment_id as legacy_wall_segment_id,
)
from .core.historical.plan_graph_migration import (
    math as math,
)
from .core.historical.plan_graph_migration import (
    migrate_graph_space as migrate_graph_space,
)
from .core.historical.plan_graph_migration import (
    normalization_radius as normalization_radius,
)
from .core.historical.plan_graph_migration import (
    parse_decimal as parse_decimal,
)
from .core.historical.plan_graph_migration import (
    point_at as point_at,
)
from .core.historical.plan_graph_migration import (
    project_graph_space as project_graph_space,
)
from .core.historical.plan_graph_migration import (
    project_parameter as project_parameter,
)
from .core.historical.plan_graph_migration import (
    quote as quote,
)
from .core.historical.plan_graph_migration import (
    read_source_point as read_source_point,
)
from .core.historical.plan_graph_migration import (
    source_node_id as source_node_id,
)
from .core.historical.plan_graph_migration import (
    squared_distance as squared_distance,
)
from .core.historical.plan_graph_migration import (
    to_numbers as to_numbers,
)
from .core.historical.plan_graph_migration import (
    validate_graph as validate_graph,
)

sys.modules[__name__] = _core
