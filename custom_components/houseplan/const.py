"""Compatibility exports for the canonical plan core; no copied algorithms."""
from .core.constants import (
    ASSETS_DIR as ASSETS_DIR,
)
from .core.constants import (
    CONF_ADMIN_ONLY as CONF_ADMIN_ONLY,
)
from .core.constants import (
    CONTENT_URL as CONTENT_URL,
)
from .core.constants import (
    DECOR_ASSETS_API_VERSION as DECOR_ASSETS_API_VERSION,
)
from .core.constants import (
    DEFAULT_CONFIG as DEFAULT_CONFIG,
)
from .core.constants import (
    DOMAIN as DOMAIN,
)
from .core.constants import (
    ERROR_CODE_FAMILIES as ERROR_CODE_FAMILIES,
)
from .core.constants import (
    ERROR_CODES as ERROR_CODES,
)
from .core.constants import (
    EXPORT_VERSION as EXPORT_VERSION,
)
from .core.constants import (
    FILES_DIR as FILES_DIR,
)
from .core.constants import (
    FILES_URL as FILES_URL,
)
from .core.constants import (
    FRONTEND_ASSETS_URL as FRONTEND_ASSETS_URL,
)
from .core.constants import (
    FRONTEND_URL as FRONTEND_URL,
)
from .core.constants import (
    IMPORT_PREVIEW_TTL_S as IMPORT_PREVIEW_TTL_S,
)
from .core.constants import (
    MAX_BACKGROUND_ASSET_BYTES as MAX_BACKGROUND_ASSET_BYTES,
)
from .core.constants import (
    MAX_CONFIG_TEXT as MAX_CONFIG_TEXT,
)
from .core.constants import (
    MAX_DECOR_ASSET_BYTES as MAX_DECOR_ASSET_BYTES,
)
from .core.constants import (
    MAX_DECOR_ASSETS_BYTES as MAX_DECOR_ASSETS_BYTES,
)
from .core.constants import (
    MAX_DECOR_ASSETS_COUNT as MAX_DECOR_ASSETS_COUNT,
)
from .core.constants import (
    MAX_EXPORT_BYTES as MAX_EXPORT_BYTES,
)
from .core.constants import (
    MAX_FILES_BYTES as MAX_FILES_BYTES,
)
from .core.constants import (
    MAX_FILES_COUNT as MAX_FILES_COUNT,
)
from .core.constants import (
    MAX_IMPORT_PREVIEWS_PER_USER as MAX_IMPORT_PREVIEWS_PER_USER,
)
from .core.constants import (
    MAX_IMPORT_PREVIEWS_TOTAL as MAX_IMPORT_PREVIEWS_TOTAL,
)
from .core.constants import (
    MAX_PLANS_BYTES as MAX_PLANS_BYTES,
)
from .core.constants import (
    MAX_PLANS_FILES as MAX_PLANS_FILES,
)
from .core.constants import (
    MAX_PLANS_LISTED as MAX_PLANS_LISTED,
)
from .core.constants import (
    MAX_SIGN_PATHS as MAX_SIGN_PATHS,
)
from .core.constants import (
    MAX_SUPPORT_ATTACHMENT_BYTES as MAX_SUPPORT_ATTACHMENT_BYTES,
)
from .core.constants import (
    MAX_SUPPORT_CONTACT_CODEPOINTS as MAX_SUPPORT_CONTACT_CODEPOINTS,
)
from .core.constants import (
    MAX_SUPPORT_MESSAGE_CODEPOINTS as MAX_SUPPORT_MESSAGE_CODEPOINTS,
)
from .core.constants import (
    MAX_SUPPORT_PREVIEWS_PER_USER as MAX_SUPPORT_PREVIEWS_PER_USER,
)
from .core.constants import (
    MAX_SUPPORT_PREVIEWS_TOTAL as MAX_SUPPORT_PREVIEWS_TOTAL,
)
from .core.constants import (
    MIN_FREE_BYTES as MIN_FREE_BYTES,
)
from .core.constants import (
    OPTIMIZE_PENDING as OPTIMIZE_PENDING,
)
from .core.constants import (
    PANEL_COMPONENT_NAME as PANEL_COMPONENT_NAME,
)
from .core.constants import (
    PANEL_FRONTEND_URL as PANEL_FRONTEND_URL,
)
from .core.constants import (
    PANEL_ICON as PANEL_ICON,
)
from .core.constants import (
    PANEL_TITLE as PANEL_TITLE,
)
from .core.constants import (
    PANEL_URL as PANEL_URL,
)
from .core.constants import (
    PANEL_URL_PATH as PANEL_URL_PATH,
)
from .core.constants import (
    PLAN_MODEL_VERSION as PLAN_MODEL_VERSION,
)
from .core.constants import (
    PLAN_ORPHAN_TTL_S as PLAN_ORPHAN_TTL_S,
)
from .core.constants import (
    PLANS_DIR as PLANS_DIR,
)
from .core.constants import (
    PLANS_URL as PLANS_URL,
)
from .core.constants import (
    SCHEDULED_GRACE_S as SCHEDULED_GRACE_S,
)
from .core.constants import (
    STORAGE_CONFIG_KEY as STORAGE_CONFIG_KEY,
)
from .core.constants import (
    STORAGE_KEY as STORAGE_KEY,
)
from .core.constants import (
    STORAGE_MINOR_VERSION as STORAGE_MINOR_VERSION,
)
from .core.constants import (
    STORAGE_VERSION as STORAGE_VERSION,
)
from .core.constants import (
    STORAGE_VIRTUAL_LIGHTS_KEY as STORAGE_VIRTUAL_LIGHTS_KEY,
)
from .core.constants import (
    SUMMARY_PANEL_API_VERSION as SUMMARY_PANEL_API_VERSION,
)
from .core.constants import (
    SUPPORT_API_VERSION as SUPPORT_API_VERSION,
)
from .core.constants import (
    SUPPORT_PREVIEW_TTL_S as SUPPORT_PREVIEW_TTL_S,
)
from .core.constants import (
    SUPPORT_RELAY_URL as SUPPORT_RELAY_URL,
)

VERSION = '2.3.0-beta.6'
INSTALL_VERSION_KEY = "installed_at_version"

# Same codes as the frontend registry. The relay's support_wire_schema.py is a
# standalone copy and spells them out; test_backend_translations.py compares.
UI_LANGUAGES = ("en", "ru", "de", "fr", "nl", "es", "tr")

CONF_AGENT_FLOOR = "agent_floor"
