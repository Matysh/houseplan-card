# Houseplan.tech stable refresh (#1741)

The public site is maintained in [justbusiness-dev/houseplansite](https://gitlab.com/justbusiness-dev/houseplansite), separately from the Home Assistant package.

## Published result

- Site main: [`7c255972711358121b0a558ee7c02a34cecff4ed`](https://gitlab.com/justbusiness-dev/houseplansite/-/commit/7c255972711358121b0a558ee7c02a34cecff4ed).
- Content commit: `ef19d2f9f7a3be87936f0e8701b6711c36d605fa`; the following commit corrects the Caddy alias syntax, without changing public content.
- Public routes: [Russian homepage](https://houseplan.tech/), [English homepage](https://houseplan.tech/en/), and the standalone editor section at `/#standalone` and `/en/#standalone`.
- Active release: `/var/www/houseplansite-releases/20261209T211948Z-7c25597`.
- Private rollback backup: `/opt/hp/backups/houseplansite-before-20261209T211948Z-1741`.

Both release feeds retain the 1.x archive and now start with all four published 2.x stable releases:

| Release | Published date (UTC) |
| --- | --- |
| v2.1.1 | 2026-12-09 |
| v2.1.0 | 2026-12-07 |
| v2.0.1 | 2026-12-03 |
| v2.0.0 | 2026-11-28 |

The copy comes from both stable user changelogs at tag v2.1.1, commit `b6f8f1df66ec65ce5f6e231541b6097ec188139f`; dates and artifact URLs come from the corresponding published GitHub Releases. Each paragraph and its issue/milestone references remain available in the expanded descriptions.

The homepages describe WebGL 2 and hardware acceleration, interactive 2D fallback, the free camera, lighting and shadows, custom GLB models, skylights, the separately installed 92-item furniture catalog, floor copying and user-confirmed MCP drafts. The localized 3D images are unchanged synthetic screenshots from the published v2.0.0 guide, with its recorded provenance.

The standalone section links to the v2.1.1 frontend ZIP, Python core wheel and site manifest. It explains the need for a host adapter/storage and pins the same-release/source-commit compatibility rule from CORE-HOST. It does not present the frontend ZIP as a complete hosted service or promise arbitrary file compatibility. Header/footer badges and the converter footer show v2.1.1.

`/ru` and `/ru/` redirect permanently to `/`, preserving query parameters. The Caddy route was exercised before and after the atomic release switch; Apache and the isolated local router carry the same alias. Other host blocks and Compare authentication credentials were preserved. The old release, configuration and Compare data/history are backed up outside the public directory.

## Follow-up release maintenance

The chosen policy is **manual updates at every stable**, documented in the site's `RELEASES.md`: update both release feeds and `content/stable.php`, take dates and exact artifact URLs from the published release, verify all version badges against `releases/latest`, and deploy/check both locales. No scheduled automation or visitor-side GitHub requests were introduced. The site remains pinned until that publication step is completed; automatic synchronization is not promised.

## Verification performed on the website

- PHP syntax and equal RU/EN content structures; exact versions, dates and detail counts for the four releases.
- Native release/archive disclosures with and without JavaScript.
- Browser checks at 320, 390, 768, 1024 and 1440 pixels; real 3D images and standalone links; no page JavaScript errors or missing site assets.
- The published standalone ZIP, wheel and manifest return 200. Manifest tag/version/source match v2.1.1 and its dereferenced commit.
- `/ru/` returns 301, including query preservation; all homepage hreflang targets return 200.
- RU/EN public pages and converter footers show v2.1.1. Google Analytics and llms.txt remain present.
- The existing accepted converter module retains SHA-256 `f740566d4570ffbb5e212588be22a1df37434d98fe3f90ccc586fa6ec4350eda`. Actual browser downloads succeeded for SH3D, Easy Floorplan, Picture Elements (1600 by 1000 input) and IFC (storey selection), in both locales. Outputs are space documents at model 11. No converter engine changes were made by #1741.
- Compare page and API return 401 with a Basic challenge for missing or invalid credentials; their persistent dataset stayed unchanged.

Website reports and downloaded synthetic outputs are archived with the private deployment evidence. These website checks are not a claim that the Houseplan product test suite or a new HA import acceptance run was executed. This repository receives only this record and the paired technical changelog entries, so its process layer is documentation with no test/build/lint runs.

## Completion route

Initial track selection is ship: one concrete result (bring the published site to the already released stable), prescribed source material and behavior, direct website verification, and rollback by restoring the release link/routing. There was no installed track to change. The external site changes are already in its main branch and deployed. This documentation record is submitted through the shared `finish` queue; S8 must be reported only after the coordinator confirms its merge.
