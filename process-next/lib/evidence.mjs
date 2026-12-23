/** Screenshots of the HA E2E scenarios against the accepted frames (#1920).
 * Never a gate: test results decide a release. An unreviewed difference stays
 * in every following report until its frame is accepted or becomes equal again.
 */
const FRAME = /^[A-Za-z0-9][A-Za-z0-9._/-]{0,240}\.png$/;
const HASH = /^[a-f0-9]{64}$/;
const OPEN = ['changed', 'size', 'new', 'missing'];
const COUNTS = ['same', ...OPEN, 'view-only', 'excluded'];
const E2E_STEP = /^e2e-(?:beta|remainder)-/;
const LABELS = { changed: 'изменился', size: 'другой размер', new: 'новый', missing: 'пропал' };
const line = (value, limit = 300) => String(value ?? '').replace(/[\x00-\x1f\x7f|<>`]/g, ' ').trim().slice(0, limit);

export const incompleteEvidence = reason => ({ schema: 1, status: 'incomplete', reason: line(reason) || 'причина не указана' });

/** Compact result of the companion's diff.json. An unreadable or partial file
 * is an incomplete comparison, never "no differences". */
export function readEvidenceDiff(diff) {
  if (diff?.schema !== 2 || !Array.isArray(diff.frames)) return incompleteEvidence('нет полного результата сравнения кадров');
  const counts = Object.fromEntries(COUNTS.map(key => [key, 0])), settled = [], unresolved = [], seen = new Set();
  for (const row of diff.frames) {
    if (!FRAME.test(row?.frame ?? '') || seen.has(row.frame) || !COUNTS.includes(row.status)
      || row.status !== 'missing' && !HASH.test(row.sha256 ?? '')) return incompleteEvidence('результат сравнения кадров повреждён');
    seen.add(row.frame); counts[row.status]++;
    if (!OPEN.includes(row.status)) { settled.push(row.frame); continue; }
    unresolved.push({ frame: row.frame, status: row.status, sha256: row.status === 'missing' ? null : row.sha256,
      ...(Number.isFinite(row.ratio) ? { ratio: row.ratio } : {}) });
  }
  return { schema: 1, status: 'complete', counts, settled, unresolved,
    ...(diff.environment?.matches === false ? { foreignEnvironment: true } : {}) };
}

/** Frame -> accepted PNG hash. The index can be newer than a reused result. */
export function acceptedFrames(index) {
  if (index?.schema !== 1 || !index.frames || typeof index.frames !== 'object') return null;
  return Object.fromEntries(Object.entries(index.frames).filter(([frame, row]) => FRAME.test(frame) && HASH.test(row?.sha256 ?? ''))
    .map(([frame, row]) => [frame, row.sha256]));
}

/** One release's comparison: all its E2E suites plus older open differences.
 * `previous` is the evidence of the last published release that had one. */
export function releaseEvidence(report, { previous = null, version = null } = {}) {
  const steps = (report?.results ?? []).filter(row => E2E_STEP.test(row.id ?? '') && row.status !== 'not-required');
  if (!steps.length) return null;
  const accepted = report.evidenceAccepted ?? null, counts = Object.fromEntries(COUNTS.map(key => [key, 0]));
  const incomplete = [], settled = new Set(), current = new Map();
  let foreignEnvironment = false;
  for (const step of steps) {
    const value = step.evidence;
    if (value?.status !== 'complete') {
      incomplete.push({ step: line(step.id, 80), reason: line(value?.reason) || 'сценарии не передали результат сравнения' }); continue;
    }
    foreignEnvironment ||= value.foreignEnvironment === true;
    for (const key of COUNTS) counts[key] += value.counts?.[key] ?? 0;
    for (const frame of value.settled ?? []) settled.add(frame);
    for (const row of value.unresolved ?? []) current.set(row.frame, row);
  }
  if (!accepted) incomplete.push({ step: 'accepted', reason: 'индекс принятых кадров недоступен' });
  // Acceptance is by exact bytes; accepting a disappearance removes the frame.
  const resolved = row => Boolean(accepted) && (row.status === 'missing' ? !Object.hasOwn(accepted, row.frame)
    : accepted[row.frame] === row.sha256);
  // A difference left from an earlier release also closes when its frame is no
  // longer accepted: its scenario was removed or renamed. A frame checked now
  // stays open, and a new one never had an accepted picture to remove.
  const closed = row => resolved(row) || Boolean(accepted) && ['changed', 'size'].includes(row.status) && !Object.hasOwn(accepted, row.frame);
  const older = new Map((previous?.unresolved ?? []).map(row => [row.frame, row])), unresolved = [];
  for (const row of current.values()) if (!resolved(row)) {
    // Only a difference that is still open is the same story; after its
    // acceptance another picture is a new difference of this release.
    const earlier = older.get(row.frame);
    unresolved.push({ ...row, since: earlier && !closed(earlier) ? earlier.since : version, checked: true });
  }
  for (const row of older.values()) if (!current.has(row.frame) && !settled.has(row.frame) && !closed(row))
    unresolved.push({ ...row, checked: false });
  unresolved.sort((a, b) => a.frame.localeCompare(b.frame));
  return { schema: 1, version, status: incomplete.length ? 'incomplete' : 'complete', counts, incomplete, unresolved,
    ...(foreignEnvironment ? { foreignEnvironment: true } : {}) };
}

/** Where each suite of this run keeps its gallery and diff.json. Local paths:
 * for the run's own output only, never for release state or a public report. */
export const evidenceGalleries = report => (report?.results ?? [])
  .filter(row => E2E_STEP.test(row.id ?? '') && typeof row.evidence?.gallery === 'string')
  .map(row => ({ step: row.id, path: row.evidence.gallery }));

export function renderGalleries(galleries, { exists = () => true } = {}) {
  if (!galleries.length) return '';
  return ['Галереи кадров, рядом с каждой лежит diff.json:',
    ...galleries.map(row => `  ${row.step}: ${row.path}${exists(row.path) ? '' : ' (файл прежнего прогона удалён)'}`)].join('\n') + '\n';
}

export function previousEvidence(state, candidateId) {
  return Object.values(state.candidates).filter(item => item.id !== candidateId && item.status === 'published' && item.evidence)
    .at(-1)?.evidence ?? null;
}

export function renderEvidence(evidence, { heading = '##' } = {}) {
  if (!evidence) return '';
  const c = evidence.counts, lines = [`${heading} Скриншоты E2E`, '',
    'Отличия не блокируют выпуск. Они остаются в отчётах, пока кадр не примут или не исправят.', '',
    `Совпало: ${c.same}; изменилось: ${c.changed + c.size}; новых: ${c.new}; пропало: ${c.missing}; `
      + `только для просмотра: ${c['view-only']}; исключено: ${c.excluded}.`];
  if (evidence.incomplete.length) lines.push('', '**Сравнение не завершено:** '
    + evidence.incomplete.map(row => `${line(row.step, 80)} — ${line(row.reason)}`).join('; ') + '.');
  if (evidence.foreignEnvironment) lines.push('', 'Кадры сняты не в том окружении, где принят эталон: часть отличий может быть вызвана шрифтами или Chromium.');
  if (evidence.unresolved.length) {
    lines.push('', `Не разобрано: **${evidence.unresolved.length}**.`, '', '| Кадр | Отличие | С версии |', '| --- | --- | --- |');
    for (const row of evidence.unresolved) {
      const share = Number.isFinite(row.ratio) && row.status === 'changed' ? `, ${(row.ratio * 100).toFixed(2)} %` : '';
      lines.push(`| ${line(row.frame, 245)} | ${LABELS[row.status] ?? 'неизвестно'}${share}${row.checked ? '' : '; в этом выпуске не проверялся'} | ${line(row.since, 80) || 'неизвестно'} |`);
    }
  } else lines.push('', evidence.status === 'complete' ? 'Неразобранных отличий нет.' : 'Среди сравнённых кадров неразобранных отличий нет.');
  return lines.join('\n') + '\n';
}
