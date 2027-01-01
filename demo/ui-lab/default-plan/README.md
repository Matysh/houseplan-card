# Default two-floor UI Lab scene

Owner-approved scene for #2159, replacing the earlier snapshot from #1554.
Ground floor opens first. The two floors contain 16 rooms, 29 openings,
52 decor objects, surface finishes, lighting and 159 layout entries.

The registry and offline readings use demo identities. The fixture
omits host coordinates, radio topology and network identifiers. The assets directory
contains two GLB models, a JPEG background and a PNG underlay indexed by
SHA-256 in the fixture. The amber palette is in `theme.css`.

`npm run ui-lab` loads this directory automatically. Use
`npm run ui-lab -- --lamps` for the extra lighting scene. Explicit `--fixture`,
`--assets` and `--theme` inputs remain supported. An explicit fixture does not
inherit these assets or this theme unless requested. `../fixture.json` remains
the small synthetic contract fixture used by the existing browser smoke.

Do not regenerate from a live HA instance or an old ZIP during deployment.
Update this reference only from a newly approved local session, preserving
synthetic bindings and checking both floors.
