"""Repair issues for House Plan.

The check runs at entry setup AND after every config save (ws_config_set),
so a plan file that goes missing — or gets re-uploaded — is reflected in the
Repairs UI without waiting for a restart. A refused plan upgrade is reported at
entry setup, because the plan itself cannot be shown until it is resolved.
"""
from __future__ import annotations

from pathlib import Path

from homeassistant.core import HomeAssistant
from homeassistant.helpers import issue_registry as ir

from .const import CONTENT_URL, DOMAIN, PLANS_DIR, PLANS_URL
from .core.geometry_object_diagnostic import GeometryObjectDiagnostic
from .store import HouseplanConfigEntry

PLAN_UPGRADE_ISSUE = "plan_upgrade_failed"


def report_plan_upgrade(
    hass: HomeAssistant, failure: str | None, diagnostic: GeometryObjectDiagnostic | None = None,
) -> None:
    """Say why an old plan stayed unconverted, or clear it after a good start."""
    if failure is None:
        ir.async_delete_issue(hass, DOMAIN, PLAN_UPGRADE_ISSUE)
        return
    # A commit rejected before writing judged the plan itself, not the disk.
    reason = "source_invalid" if failure == "write_rejected" else failure
    key = f"plan_upgrade_{reason}"
    placeholders = None
    if diagnostic is not None and reason == "source_invalid" and diagnostic.kind == "opening":
        key = f"plan_upgrade_opening_{diagnostic.reason}"
        placeholders = {
            "space": diagnostic.space_title or diagnostic.space or "—", "id": diagnostic.id,
            "host": diagnostic.host or "—", "room": diagnostic.room or "—",
        }
    ir.async_create_issue(
        hass, DOMAIN, PLAN_UPGRADE_ISSUE, is_fixable=False,
        severity=ir.IssueSeverity.ERROR, translation_key=key,
        **({"translation_placeholders": placeholders} if placeholders is not None else {}),
    )


async def async_check_plan_files(hass: HomeAssistant, entry: HouseplanConfigEntry) -> None:
    """Raise an issue for every space whose plan file is missing on disk."""
    cfg_raw = await entry.runtime_data.config_store.async_load() or {}
    spaces = cfg_raw.get("config", {}).get("spaces", [])
    plans_dir = Path(hass.config.path(PLANS_DIR))

    def _missing() -> list[tuple[str, str]]:
        res = []
        for sp in spaces:
            url = sp.get("plan_url") or ""
            # both the legacy static URL and the authenticated content URL
            prefix = None
            if url.startswith(PLANS_URL + "/"):
                prefix = PLANS_URL + "/"
            elif url.startswith(CONTENT_URL + "/plans/_/"):
                prefix = CONTENT_URL + "/plans/_/"
            if prefix is None:
                continue  # external/legacy URL — not ours to verify
            fname = url[len(prefix) :].split("?", 1)[0]
            if not (plans_dir / fname).is_file():
                res.append((sp.get("id", "?"), fname))
        return res

    missing = await hass.async_add_executor_job(_missing)
    broken = set()
    for space_id, fname in missing:
        broken.add(space_id)
        ir.async_create_issue(
            hass,
            DOMAIN,
            f"broken_plan_{space_id}",
            is_fixable=False,
            severity=ir.IssueSeverity.WARNING,
            translation_key="broken_plan",
            translation_placeholders={"space": space_id, "file": fname},
        )
    # Clear stale issues. Iterating the CURRENT spaces could only ever clear
    # issues for spaces that still exist, so deleting or renaming a space with a
    # missing plan left its warning in Repairs forever, with nothing left to fix
    # it (HP-1454-09). Enumerate what we actually published instead.
    registry = ir.async_get(hass)
    stale = [
        issue_id
        for (domain, issue_id) in list(registry.issues)
        if domain == DOMAIN
        and issue_id.startswith("broken_plan_")
        and issue_id[len("broken_plan_") :] not in broken
    ]
    for issue_id in stale:
        ir.async_delete_issue(hass, DOMAIN, issue_id)
