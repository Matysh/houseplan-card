"""Compatibility for reading device entries across Home Assistant releases."""
from __future__ import annotations

from collections.abc import Iterable, Mapping
from typing import Protocol, TypeVar, overload


class _RegistryEntry(Protocol):
    @property
    def id(self) -> str: ...


_Entry = TypeVar("_Entry", bound=_RegistryEntry)


@overload
def registry_device_entries(entries: Mapping[str, _Entry]) -> Iterable[_Entry]: ...


@overload
def registry_device_entries(entries: Iterable[_Entry]) -> Iterable[_Entry]: ...


def registry_device_entries(entries: Iterable[_Entry] | Mapping[str, _Entry]) -> Iterable[_Entry]:
    """Older registries map IDs to entries; current registries yield entries directly."""
    return entries.values() if isinstance(entries, Mapping) else entries
