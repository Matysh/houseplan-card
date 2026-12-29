# House Plan furniture catalog 2026.12.29.1

For [#1778](https://github.com/Matysh/houseplan-card/issues/1778): 16 lamp models
describe how they shine (`light`), seats give the height of their cushion
(`surface_cm`). Two wall tracks, horizontal and vertical, are derived from
`light_track`; `tools/furniture-catalog/wall_tracks.py` in the main repository
builds them.

All 165 previous items keep their IDs, models and sizes. House Plan 2.2.1 and
2.3.0-beta.2 read this catalog and ignore the new fields. The package is a
recommendation for the next House Plan release, not an update to either
automatic pointer for releases already in use.
