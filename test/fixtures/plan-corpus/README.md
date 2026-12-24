# Real homes of past releases (#1979)

Synthetic plans do not repeat what a home collects over months of edits. These
files are the owner's own installation, saved by different releases and made
anonymous. Each file holds one pair: the plan and the device positions.
`passports.json` states where it came from and what must happen to it.

| Group | Format | Expected outcome |
|---|---|---|
| `obsolete` | before the model 11 graph | refused with `obsolete_plan_format`, both stores stay as they were |
| `grid` | model 11, grid coordinates (v1.84.0 to v2.1.3) | converted to centimetres in the same physical size |
| `current` | v2.2.0 and later, centimetres | loaded without a change |

`tests_backend/test_ha_plan_corpus.py` runs them through the real integration
start and the import of a full JSON and a full ZIP.
`test/plan-corpus-view.test.mjs` holds the card to the same numbers. Both
measure the stored numbers themselves and do not use product code for it. Every
beta and stable runs them, and so does a task that changes a plan reader.

## What was changed

`scripts/plan_corpus_snapshot.py` keeps geometry, sizes and the ids of floors,
rooms, walls and openings. It replaces names of rooms, areas, devices and
entities with numbered ones, and removes models, descriptions, links, manuals
and the direction of north. A text field without a rule stops the script.

## Adding a snapshot

Do it before a stable that changes the stored format, from the release that is
installed at that moment. Existing snapshots are never rewritten.

1. In House Plan choose **General settings → Backups and maintenance → Export**
   and save the full copy.
2. Run `python scripts/plan_corpus_snapshot.py EXPORT NAME GROUP`. The name is
   the release that made the export.
3. If the script names a field without a rule, decide whether the field is
   private and add the rule. Do not keep an unknown text.
4. Add the new file to `test/fixtures/845-wall-corpus-current-identities.json`:
   `test/wall-identity-corpus.test.mjs` reads every stored plan and fails until
   each one is listed. Records of older files must not change.
5. When the supported format moves, change the group and the outcome in the
   passports, not the files.
