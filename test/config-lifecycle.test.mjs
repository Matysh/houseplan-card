import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CONFIG_FIELD_REGISTRY } from '../scripts/config-field-registry.mjs';
import { COMPATIBILITY_AUDIT, COMPATIBILITY_BRANCHES, PUBLISHED_STABLES, publishedStableSequence, sunsetUntil } from '../scripts/config-compatibility-catalog.mjs';
import { auditErrors, auditTotals, renderCompatibilityAudit } from '../scripts/config-compatibility-report.mjs';
import { lifecycleState, lifecycleWarnings, validateLifecycle, verifyAnchors } from '../scripts/config-lifecycle.mjs';
import { checkInventory, matchesDigest, scanCompatibility } from '../scripts/config-compatibility-inventory.mjs';
import { checkRetiredForms } from '../scripts/retired-form-guard.mjs';
import { guardCoordinateWorkspace } from '../scripts/coordinate-unit-guard.mjs';

test('#1015 every field and actual branch has a typed since/until/provenance and real source anchors', () => {
  assert.deepEqual(validateLifecycle(), []);
  assert.deepEqual(verifyAnchors(new URL('../', import.meta.url)), []);
  assert.ok(CONFIG_FIELD_REGISTRY.every((entry) => entry.lifecycle.until));
  for (const property of ['since', 'until', 'provenance']) {
    const entries = structuredClone(CONFIG_FIELD_REGISTRY);
    delete entries[0].lifecycle[property];
    assert.ok(validateLifecycle(entries).some((item) => item.includes('missing lifecycle')));
  }
});

test('#1015 expiry follows two subsequent published stables, including patches and skipped version numbers', () => {
  const input = [
    { tagName: 'v2.1.0', publishedAt: '2026-01-01' },
    { tagName: 'v2.9.0-beta.1', publishedAt: '2026-01-02' },
    { tagName: 'v2.4.0', publishedAt: '2026-01-03', isDraft: true },
    { tagName: 'v2.1.1', publishedAt: '2026-01-04' },
    { tagName: 'v2.8.0', publishedAt: '2026-01-05' },
  ];
  const sequence = publishedStableSequence(input);
  assert.deepEqual(sequence, ['v2.1.0', 'v2.1.1', 'v2.8.0']);
  const since = { kind: 'stable', release: 'v2.1.0' };
  assert.deepEqual(sunsetUntil(since, sequence.slice(0, 2)), { kind: 'pending', after: 'v2.1.0', count: 2, remaining: 1 });
  assert.equal(sunsetUntil(since, sequence).release, 'v2.8.0');
  const branch = { since, decision: { kind: 'remove' }, proof: ['executed'], allInputsCanonical: true };
  assert.equal(lifecycleState(branch, sequence, 'v2.8.0').eligible, false, 'support lasts through the second stable');
  assert.equal(lifecycleState(branch, [...sequence, 'v2.9.0']).eligible, true);
  assert.equal(lifecycleState(branch, sequence, 'v2.9.0-beta.1').reached, false);
});

test('#1015 real stable deadlines warn only affected branches and never turn keep into removal authority', () => {
  assert.ok(PUBLISHED_STABLES.includes('v2.1.3'));
  const recent = COMPATIBILITY_BRANCHES.find((branch) => branch.id === 'space-font-scale');
  assert.deepEqual(recent.until, { kind:'stable', release:'v1.83.1', after:'v1.82.0', count:2 });
  assert.equal(lifecycleState(recent).reached, true);
  assert.equal(lifecycleState(recent).eligible,false,'the retained rollback mirror does not expire by date alone');
  const warnings = lifecycleWarnings(['src/room-appearance.ts']);
  assert.deepEqual(warnings.map((item) => [item.id, item.until, item.eligible]), [['room-appearance', 'v1.84.0', false]]);
  assert.deepEqual(lifecycleWarnings(['src/vacuum.ts', 'src/logic.ts', 'src/editors/decor/geometry.ts'])
    .filter(({ id }) => COMPATIBILITY_AUDIT.find(row => row.id === id).result.status === 'reader-removed'), []);
  assert.deepEqual(lifecycleWarnings(['src/houseplan-header.ts']), []);
  assert.deepEqual(COMPATIBILITY_BRANCHES.filter((branch) => lifecycleState(branch).eligible).map((branch) => branch.id), ['weather-option']);
  const invalid = structuredClone(COMPATIBILITY_BRANCHES);
  const dated = invalid.find(branch => branch.since.kind === 'stable');
  assert.ok(dated, 'the invalid deadline control needs a proven stable branch');
  dated.until = {...dated.until,release:'v0.0.0'};
  assert.ok(validateLifecycle(CONFIG_FIELD_REGISTRY, invalid).some((item) => item.includes('invalid two-stable until')));
});

test('#1860 audit covers current mechanisms and every named input; rendered evidence remains in sync', () => {
  const root=new URL('../',import.meta.url), audit=structuredClone(COMPATIBILITY_AUDIT);
  assert.deepEqual(auditErrors(root),[]);
  assert.equal(auditTotals().mechanisms.registered,COMPATIBILITY_BRANCHES.length);
  assert.equal(new Set(PUBLISHED_STABLES).size,PUBLISHED_STABLES.length);
  const candidates=audit.filter(row=>row.decision==='cleanup-candidate');
  assert.deepEqual(candidates.map(row=>row.id),[]);
  const derived=audit.find(row=>row.id==='derived-segments');
  assert.equal(derived.decision,'retired-runtime');
  assert.deepEqual(derived.locations,['entry-adapter','versioned-migration']);
  assert.equal(lifecycleState(COMPATIBILITY_BRANCHES.find(branch=>branch.id===derived.id)).eligible,false,'retained old inputs still need a decoder');
  assert.ok(candidates.every(row=>row.proofGap && !lifecycleState(COMPATIBILITY_BRANCHES.find(branch=>branch.id===row.id)).eligible));
  const room=audit.find(x=>x.id==='room-appearance');
  assert.deepEqual([room.since.release,room.until.release],['v1.83.0','v1.84.0']);
  const opening=audit.find(x=>x.id==='opening-features');
  assert.equal(opening.additive[0].since.release,'v2.1.0');
  assert.notEqual(opening.since.release,opening.additive[0].since.release,'v2 evidence cannot substitute for v1 provenance');
  const units=audit.find(x=>x.id==='centimetre-coordinates');
  assert.equal(units.until.kind,'keep','an unreleased replacement does not start a sunset');
  assert.deepEqual(audit.filter(x=>x.decision==='upgrade-archive-only').map(x=>x.id),['square-canvas','store-background-1.1']);
  const done=status=>audit.filter(row=>row.result.status===status).map(row=>row.id);
  assert.deepEqual(done('reader-removed'),['display-ripple','vacuum-trail','plan-scale','space-glow','room-glow','decor-width','decor-text-size','derived-segments','weather-option']);
  assert.deepEqual(done('isolated'),['centimetre-coordinates','square-canvas','wall-model-chain','store-background-1.1']);
  assert.equal(audit.length,35,'every mechanism keeps its outcome row, including migrated lighting (#2036)');
  assert.equal(audit.find(row => row.id === 'space-lighting').decision,'retain');
  const wrong=structuredClone(COMPATIBILITY_AUDIT);
  wrong.find(row=>row.id==='room-appearance').result.status='reader-removed';
  delete wrong.find(row=>row.id==='content-url').result.review;
  assert.deepEqual(auditErrors(root,wrong),['Outcome contradicts the audit: room-appearance','Mechanism without an outcome: content-url']);
  delete audit[0].removalGate;
  assert.ok(auditErrors(root,audit).includes('Incomplete audit mechanism: centimetre-coordinates'));
  const text=readFileSync(new URL('../docs/CONFIG-COMPATIBILITY-INVENTORY.md',import.meta.url),'utf8').replaceAll('\r\n','\n');
  assert.equal(text.split('<!-- generated audit start -->\n')[1]?.split('\n<!-- generated audit end -->')[0],renderCompatibilityAudit());
});

test('#1015 current source inventory is complete and orphan/missing/duplicate records fail closed', () => {
  const inventory = JSON.parse(readFileSync(new URL('../scripts/config-compatibility-inventory.json', import.meta.url)));
  const hits = scanCompatibility();
  assert.deepEqual(checkInventory(hits, inventory), []);
  assert.ok(hits.length > 500, 'historical223 is not silently reused');
  assert.ok(checkInventory(hits, { ...inventory, hits: inventory.hits.slice(1) }).some((item) => item.includes('orphan source hit')));
  assert.ok(checkInventory(hits, { ...inventory, hits: [...inventory.hits, inventory.hits[0]] }).some((item) => item.includes('duplicate')));
  const missing = [...hits, { id: 'new-hit', path: 'src/new.ts', line: 1, text: 'legacy persisted field', occurrence: 1 }];
  assert.ok(checkInventory(missing, inventory).some((item) => item.includes('orphan source hit')));
  assert.notEqual(matchesDigest(missing), inventory.matchesSha256);
});

test('#1865 a retired config spelling is read only at its named boundary', () => {
  const errors = checkRetiredForms();
  assert.deepEqual(errors, [], errors.join('\n'));
});

test('#1852 only named compatibility adapters retain a legacy physical unit', () => {
  const violations = guardCoordinateWorkspace();
  assert.deepEqual(violations, [], violations.join('\n'));
});
