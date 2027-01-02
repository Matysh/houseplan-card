"""Public geometry context, independent of validation messages and filesystem paths."""
from __future__ import annotations

from dataclasses import dataclass
from typing import Any

import voluptuous as vol


def _identifier(value: object) -> str | None:
    return value if isinstance(value, str) and 0 < len(value) <= 64 else None


def _name(value: object) -> str | None:
    return value if isinstance(value, str) and 0 < len(value) <= 256 else None


@dataclass(frozen=True, slots=True)
class GeometryObjectDiagnostic:
    reason: str
    kind: str
    id: str
    space: str | None
    space_title: str | None
    host: str | None = None
    room: str | None = None

    def record(self, origin: str) -> dict[str, str]:
        result = {"reason": self.reason, "type": self.kind, "id": self.id, "origin": origin}
        for key in ("space", "space_title", "host", "room"):
            if value := getattr(self, key):
                result[key] = value
        return result

    def source_ids(self, space_id: str, original: dict, maps: dict) -> GeometryObjectDiagnostic | None:
        """Only report an ID in the imported file if the corresponding mapping proves it."""
        if self.space != space_id:
            return None
        namespace = self.kind
        collection = {"wall": "wall_segments", "partition": "partitions", "opening": "openings"}[namespace]
        matches = [source for source, target in maps.get(namespace, {}).items() if target == self.id]
        source = _identifier(matches[0]) if len(matches) == 1 else None
        if source is None:
            return None
        raw: dict = next((row for row in original.get(collection, [])
                          if isinstance(row, dict) and _identifier(row.get("id")) == source), {})
        return object_diagnostic(self.reason, self.kind, raw, original)


class GeometryObjectInvalid(vol.Invalid):
    def __init__(self, message: str, diagnostic: GeometryObjectDiagnostic) -> None:
        self.geometry_object = diagnostic
        super().__init__(message)


def object_diagnostic(reason: str, kind: str, obj: dict, space: dict) -> GeometryObjectDiagnostic | None:
    object_id = _identifier(obj.get("id"))
    if object_id is None:
        return None
    raw_host = obj.get("host")
    host = raw_host if isinstance(raw_host, dict) else {}
    host_id = _identifier(host.get("id"))
    wall_id = host_id if host.get("kind") == "wall" else object_id if kind == "wall" else None
    rooms = [room for room in space.get("rooms", []) if isinstance(room, dict)
             and wall_id and wall_id in (room.get("wall_ids") or ())]
    room = _name(rooms[0].get("name")) if len(rooms) == 1 else None
    return GeometryObjectDiagnostic(reason, kind, object_id, _identifier(space.get("id")),
                                    _name(space.get("title")), host_id, room)


def geometry_diagnostic(error: BaseException) -> GeometryObjectDiagnostic | None:
    """Retain the first typed refusal through transport and schema wrappers."""
    pending = [error]
    seen: set[int] = set()
    absent = object()
    while pending:
        current = pending.pop()
        if id(current) in seen:
            continue
        seen.add(id(current))
        diagnostic = getattr(current, "geometry_object", absent)
        if diagnostic is not absent:
            return diagnostic if isinstance(diagnostic, GeometryObjectDiagnostic) else None
        if current.__cause__ is not None:
            pending.append(current.__cause__)
        if isinstance(current, vol.MultipleInvalid):
            pending.extend(reversed(current.errors))
    return None


def geometry_error_payload(error: BaseException, origin: str) -> dict[str, Any]:
    diagnostic = geometry_diagnostic(error)
    return {"geometry_object": diagnostic.record(origin)} if diagnostic else {}
