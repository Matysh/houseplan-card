"""Protect GLB placements from writes by clients which do not edit them."""
from __future__ import annotations

import voluptuous as vol

MODEL_ASSETS_API = 1


class ModelAssetClientOutdatedError(vol.Invalid):
    code = "model_assets_client_outdated"

    def __init__(self):
        super().__init__("Reload or update House Plan before editing a 3D model")


def _placements(config):
    if not isinstance(config, dict) or not isinstance(config.get("spaces"), list):
        return []
    result = []
    for space in config["spaces"]:
        if isinstance(space, dict) and isinstance(space.get("decor"), list):
            result.extend((space.get("id"), item) for item in space["decor"]
                          if isinstance(item, dict) and item.get("kind") == "model3d")
    return sorted(result, key=lambda item: (str(item[0]), str(item[1].get("id"))))


def guard_model_assets_write(candidate, previous, capability):
    if type(capability) is int and capability == MODEL_ASSETS_API:
        return
    if _placements(candidate) != _placements(previous):
        raise ModelAssetClientOutdatedError()
