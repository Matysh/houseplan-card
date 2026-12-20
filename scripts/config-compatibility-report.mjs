#!/usr/bin/env node
// Render the registered #1015 policies and the #1860 scope without a runtime scan
// or a network dependency. Live scan/release provenance are separate evidence.
import { readFileSync } from 'node:fs';
import published from './config-published-releases.json' with { type:'json' };
import { COMPATIBILITY_AUDIT, PUBLISHED_STABLES } from './config-compatibility-catalog.mjs';
import { AUDIT_DECISIONS, AUDIT_LOCATIONS, COMPATIBILITY_INPUTS } from './config-compatibility-boundaries.mjs';
import { isMainModule } from './spawn-portable.mjs';

const counts = (rows, key, many=false) => {
  const result={};
  for (const row of rows) for (const value of (many?row[key]:[row[key]])) result[value]=(result[value]??0)+1;
  return result;
};
export const auditTotals = (rows=COMPATIBILITY_AUDIT) => ({
  mechanisms:counts(rows,'sourceKind'), decisions:counts(rows,'decision'), locations:counts(rows,'locations',true),
});

function anchorErrors(root, record, anchors) {
  return anchors.flatMap(({path,symbol}) => {
    try { return symbol.split('/').some(s=>s && readFileSync(new URL(path,root),'utf8').includes(s))
      ? [] : ['Missing anchor '+record+': '+path+'#'+symbol]; }
    catch { return ['Missing anchor file '+record+': '+path]; }
  });
}

export function auditErrors(root, rows=COMPATIBILITY_AUDIT) {
  const errors=[], seen=new Set(), reached=new Set();
  for (const r of rows) {
    if (seen.has(r.id)) errors.push('Duplicate audit mechanism: '+r.id);
    seen.add(r.id);
    if (!r.oldForm || !r.newForm || !r.producer || !r.values || !r.removalGate || !r.since || !r.until ||
        !Object.hasOwn(AUDIT_DECISIONS,r.decision) || !Array.isArray(r.locations) || !r.anchors?.length || !r.inputs?.length ||
        !(r.evidence?.length || r.proofGap)) {
      errors.push('Incomplete audit mechanism: '+r.id);
      continue;
    }
    for (const location of r.locations) if (!Object.hasOwn(AUDIT_LOCATIONS,location)) errors.push('Unknown placement: '+r.id+'/'+location);
    for (const input of r.inputs) {
      if (!Object.hasOwn(COMPATIBILITY_INPUTS,input)) errors.push('Unknown input: '+r.id+'/'+input);
      else reached.add(input);
    }
    errors.push(...anchorErrors(root,r.id,r.anchors));
    for (const path of r.evidence??[]) try { readFileSync(new URL(path,root)); }
    catch { errors.push('Missing evidence file '+r.id+': '+path); }
  }
  for (const [id,input] of Object.entries(COMPATIBILITY_INPUTS)) {
    if (!reached.has(id)) errors.push('Unaudited input: '+id);
    errors.push(...anchorErrors(root,id,input.anchors));
    for (const path of input.evidence) try { readFileSync(new URL(path,root)); }
    catch { errors.push('Missing evidence file '+id+': '+path); }
  }
  return errors;
}

const anchor = ({path,symbol}) => `[${symbol}](../${path})`;
const evidence = paths => paths.map(path => `[${path.split('/').at(-1)}](../${path})`).join(', ');
const stable = ({release,commit}) => `[${release}](https://github.com/Matysh/houseplan-card/releases/tag/${release}) ([${commit.slice(0,8)}](https://github.com/Matysh/houseplan-card/commit/${commit}))`;
const sinceText = since => since.kind==='stable' ? stable(since) : since.reason;
const untilText = until => until.kind==='stable' ? `${until.release} (inclusive)`
  : until.kind==='pending' ? `pending: ${until.remaining} more stable publication(s) after ${until.after}` : 'not scheduled (keep)';

export function renderCompatibilityAudit(rows=COMPATIBILITY_AUDIT) {
  const totals=auditTotals(rows);
  const header = [
    `Snapshot: ${PUBLISHED_STABLES.length} published stable releases through **${PUBLISHED_STABLES.at(-1)}** (${published.capturedAt}).`,
    '',
    `Mechanisms: **${totals.mechanisms.registered}** registered persisted entries, plus **${totals.mechanisms.boundary}** named source/envelope boundary checks (not additional persisted-field branches).`,
    '',
    'Locations overlap: count a mechanism once per location, not per file, consumer or keyword hit.',
    '',
    '| Location | Mechanisms | Meaning |','|---|---:|---|',
    ...Object.entries(AUDIT_LOCATIONS).map(([id,label])=>`| ${id} | ${totals.locations[id]??0} | ${label} |`),
    '',
    '| Audit disposition | Mechanisms | Meaning |','|---|---:|---|',
    ...Object.entries(AUDIT_DECISIONS).map(([id,label])=>`| ${id} | ${totals.decisions[id]??0} | ${label} |`),
    '',
    '### Input paths',
    '',
    '| Input | Owning sources and existing evidence |','|---|---|',
    ...Object.entries(COMPATIBILITY_INPUTS).map(([id,input])=>`| <a id="input-${id.toLowerCase()}"></a>${id} | ${input.label}. ${input.anchors.map(anchor).join(', ')}. Evidence: ${evidence(input.evidence)}. |`),
    '',
    '### Decisions by mechanism',
    '',
    'Evidence links are named existing witnesses, not a claim that every referred test was rerun for #1860 or that it proves all supported inputs.',
    '',
  ];
  return header.concat(rows.flatMap(r=>[
    `#### ${r.id} — ${r.decision}`,
    '',
    `- Form: ${r.oldForm} → ${r.newForm}.`,
    `- Producer: ${r.producer} Inputs: ${r.inputs.map(id=>`[${id}](#input-${id.toLowerCase()})`).join(', ')}.`,
    `- Consumers/boundaries: ${r.anchors.map(anchor).join(', ')}. Values: ${r.values}`,
    `- First stable: ${sinceText(r.since).replace(/\\.$/,'')}. Until: **${untilText(r.until)}**.`+
      (r.additive?.length?` Additive availability (not a retirement decision): ${r.additive.map(x=>`${x.feature}: ${stable(x.since)}`).join(', ')}.`:''),
    `- Removal gate: ${r.removalGate} Evidence: ${evidence(r.evidence??[])||'not yet established'}.`+
      (r.proofGap?` Missing proof: ${r.proofGap}`:''),
    '',
  ])).join('\n');
}

if (isMainModule(import.meta.url)) process.stdout.write(renderCompatibilityAudit());
