# Frozen plans of earlier releases (#1864)

Each directory holds one synthetic home as the code of that tag wrote it: the
two Store files, portable JSON and, for 2.x, a full ZIP. `provenance.json`
records the tag, commit and SHA-256 of every file.

Their wall identities are also recorded in
`test/fixtures/845-wall-corpus-current-identities.json`.

Do not edit these files or regenerate them with newer code. To add a tag, extend
`tools/generate_historical_producer_fixtures.py`; `--check` runs the archived
tags again and compares the result. Expected values are stated independently in
`tests_backend/historical_home.py`.

The v1.84.0 files have the first stable graph format. The three v2.1.3
`untouched-*` files were produced with the version's scalar-only decoder
from the v1.80.1 Store. They show the old model and the scalar passport that
remain until a structural change, alongside the retained original export.
