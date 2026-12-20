// Copied into the companion's private lab by prepareConverterSuite, never its checkout.
import { test, expect } from '@playwright/test';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CONVERTER_CASES, CONVERTER_URL } from './process-next-converter-cases.mjs';
import { openMaintenance, chooseBackup, previewReply } from './lib/backup.mjs';
import { planConfig, planLayout, waitForConfig } from './lib/ha-ws.mjs';
import { expectPlanDrawn, evidence, stageOf } from './lib/ha-page.mjs';
import { selectSpace, field, enterEditor, useTool, centreOf, toClient } from './lib/plan.mjs';
import { HP, hp } from './lib/hooks.mjs';

const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const values = (rows, key) => (rows ?? []).map(row => row[key]).sort();
const roomNames = space => values(space.rooms, 'name');

// Named explicit input for local qualification. Ordinary #1179 has neither
// variable: it still fetches the actual public page and its external resources.
const candidateRoot = process.env.HP_CONVERTER_LOCAL_ROOT;
const candidateTarget = process.env.HP_CONVERTER_LOCAL_TARGET;
const candidateUrl = candidateRoot ? 'http://127.0.0.1/houseplan-converter-candidate/' : CONVERTER_URL;

function assertGeometry(actual, expected) {
  const normal = (point, space) => point.map(value => Math.round(value * (space.cell_cm ?? 5) * 240 * 1000));
  const measurements = space => ({
    rooms: (space.rooms || []).map(room => [room.name, room.poly.map(pt => normal(pt, space))]),
    partitions: (space.partitions || []).map(item => [normal(item.a, space), normal(item.b, space), item.cm]),
    openings: (space.openings || []).map(item => [item.type, ...normal([item.x, item.y, item.length], space)]),
    decor: (space.decor || []).map(item => [item.kind, ...normal([item.x, item.y, item.w ?? 0, item.h ?? 0], space), item.size_cm ?? null]),
    backdrop: space.plan_url ? [space.plan_aspect, ...normal([space.plan_x, space.plan_y], space),
      space.plan_scale_x, space.plan_scale_y] : null,
  });
  expect(measurements(actual)).toEqual(measurements(expected));
  return measurements(actual);
}

async function reopenConvertedSpace(page, host, space, markers) {
  await page.reload();
  await expect(host.locator(HP.ready)).toBeVisible({ timeout: 60_000 });
  await selectSpace(host, space.id);
  if (space.rooms?.length) await expectPlanDrawn(page, host);
  else {
    // Picture Elements has no rooms by design. Its painted surface and actual
    // device markers, not seed-room counts, are the reload witness.
    await expect(stageOf(host)).toBeVisible();
    await expect(host.locator(HP.room)).toHaveCount(0);
    if (markers.length) await expect(host.locator(hp('device', { id: markers[0].id })).first()).toBeVisible();
  }
}

async function renameCandidateSpace(page, host, space, markers) {
  await host.locator(hp('space-settings', { id: space.id })).first().click();
  const dialog = host.locator(HP.dialog('space')).first();
  const title = space.title + ' — edited';
  await field(dialog, 'space-title').fill(title);
  await dialog.locator(HP.dialogConfirm).first().click();
  await waitForConfig(config => config.spaces.some(item => item.id === space.id && item.title === title));
  await reopenConvertedSpace(page, host, space, markers);
  return (await planConfig()).config.spaces.find(item => item.id === space.id);
}

/** IFC output must remain editable through actual HA writers, then reload. */
async function editIfcSpace(page, host, original, testInfo) {
  await evidence(testInfo,page,'converter-ifc-before-edit');
  await enterEditor(host,'plan');await useTool(host,'select');
  const graph=original.plan_graph, degree=id=>graph.edges.filter(e=>e.from===id||e.to===id).length;
  const edge=graph.edges.find(e=>e.kind==='partition'&&degree(e.from)===1&&degree(e.to)===1);
  expect(edge,'synthetic IFC has an isolated editable wall').toBeTruthy();
  const partition=original.partitions.find(p=>p.id===edge.id);
  // Native partitions are the canonical graph projection: a=from, b=to.
  const key='a', opposite='b';
  const handle=host.locator(hp('wall-node',{'data-node':edge.from})).first();
  await expect(handle).toBeInViewport({ratio:1});
  // The receiving floor's wire format determines the gesture distance, not
  // whether the IFC was downloaded from the public site or a candidate URL.
  const cellCm = original.coordinate_version === 1 ? 1 : (original.cell_cm ?? 5);
  const delta = 30 / (240 * cellCm);
  const start=await centreOf(handle), target=await toClient(host,(partition[key][0]+delta)*1000,(partition[key][1]+delta)*1000);
  await page.mouse.move(start.x,start.y);await page.mouse.down();await page.mouse.move(target.x,target.y,{steps:6});await page.mouse.up();
  const movedNode=await waitForConfig(c=>{
    const p=c.spaces.find(s=>s.id===original.id)?.partitions?.find(p=>p.id===partition.id);
    return p&&JSON.stringify(p[key])!==JSON.stringify(partition[key]);
  });
  expect(movedNode.spaces.find(s=>s.id===original.id).partitions.find(p=>p.id===partition.id)[opposite]).toEqual(partition[opposite]);
  await page.mouse.click((await centreOf(handle)).x,(await centreOf(handle)).y,{button:'right'});
  await expect(host.locator(hp('node-context-menu')).first()).toBeVisible();await page.keyboard.press('Escape');
  const opening=movedNode.spaces.find(s=>s.id===original.id).openings.find(o=>o.type==='window');
  const angle=opening.angle*Math.PI/180,from=await toClient(host,opening.x*1000,opening.y*1000);
  const to=await toClient(host,(opening.x+delta*Math.cos(angle))*1000,(opening.y+delta*Math.sin(angle))*1000);
  await page.mouse.move(from.x,from.y);await page.mouse.down();await page.mouse.move(to.x,to.y,{steps:6});await page.mouse.up();
  const movedOpening=await waitForConfig(c=>{
    const o=c.spaces.find(s=>s.id===original.id)?.openings?.find(o=>o.id===opening.id);
    return o&&(o.x!==opening.x||o.y!==opening.y);
  });
  expect(movedOpening.spaces.find(s=>s.id===original.id).openings.find(o=>o.id===opening.id).length).toBe(opening.length);
  const room=original.rooms.find(r=>r.name==='West');
  await host.locator(hp('room-settings')).nth(original.rooms.indexOf(room)).click();
  const dialog=host.locator(HP.dialog('room')).first();await expect(dialog).toBeVisible();
  await field(dialog,'room-name').fill('IFC edited');await dialog.locator(HP.dialogConfirm).first().click();
  const saved=await waitForConfig(c=>c.spaces.find(s=>s.id===original.id)?.rooms?.some(r=>r.id===room.id&&r.name==='IFC edited'));
  const expected=saved.spaces.find(s=>s.id===original.id);
  await page.reload();await expectPlanDrawn(page,host);await selectSpace(host,original.id);
  expect((await planConfig()).config.spaces.find(s=>s.id===original.id)).toEqual(expected);
  await evidence(testInfo,page,'converter-ifc-after-edit-reload');
  return {node:true,opening:true,room:true,reload:true};
}

for (const fixture of CONVERTER_CASES) test(fixture.title, async ({ page, browser }, testInfo) => {
  const report = { format: fixture.id, status: 'unavailable', phase: candidateRoot ? 'candidate-page' : 'published-page',
    startedAt: new Date().toISOString(), candidate: process.env.HOUSEPLAN_REF,
    expectedVersion: process.env.HOUSEPLAN_EXPECTED_VERSION, fixture: fixture.file };
  const directory = process.env.HP_CONVERTER_REPORT_DIR;
  if (!directory) throw Error('Private converter report directory is required');
  mkdirSync(directory, { recursive: true });
  const persist = () => writeFileSync(path.join(directory, `${fixture.id}.json`), JSON.stringify(report, null, 2));
  persist();
  let external;
  try {
    // Never give the public converter the HA browser's authentication/storage.
    external = await browser.newContext({ storageState: { cookies: [], origins: [] }, acceptDownloads: true, locale: 'en-US' });
    if (candidateRoot) {
      if (!path.isAbsolute(candidateRoot) || !['current', 'compatible'].includes(candidateTarget))
        throw Error('Local converter requires an absolute candidate root and explicit output target');
      await external.route('**/*', route => route.request().url() === candidateUrl
        ? route.fulfill({ path: path.join(candidateRoot, 'scripts/sh3d-convert/dist/index.html'), contentType: 'text/html' })
        : route.abort());
    }
    const converter = await external.newPage();
    const resources = [], pending = [];
    converter.on('response', response => {
      if (new URL(response.url()).origin === new URL(candidateUrl).origin
          && ['script', 'stylesheet'].includes(response.request().resourceType())) {
        pending.push(response.body().then(bytes => resources.push({ url: response.url(), sha256: hash(bytes) }))
          .catch(error => resources.push({ url: response.url(), unavailable: error.message })));
      }
    });
    const response = await converter.goto(candidateUrl, { waitUntil: 'domcontentloaded', timeout: 30000 });
    if (!response?.ok()) throw Error(`Converter HTTP ${response?.status() ?? 'no response'}`);
    const html = await response.body();
    const pageReport = { requestedUrl: candidateUrl, url: response.url(), sha256: hash(html),
      etag: response.headers().etag ?? null, lastModified: response.headers()['last-modified'] ?? null, resources };
    if (candidateRoot) report.candidatePage = pageReport;
    else report.published = pageReport;
    await testInfo.attach(candidateRoot ? 'candidate-converter.html' : 'published-converter.html', { body: html, contentType: 'text/html' });
    report.phase = 'conversion'; report.status = 'failed';
    persist();
    // The published site has visible format buttons and a hidden backing select.
    // Do not drive the different UI of the repository's offline HTML artifact.
    if (candidateRoot) await converter.locator('#format').selectOption(fixture.id);
    else {
      const offered = await converter.locator('button[data-format]').evaluateAll(buttons => buttons.map(button => button.dataset.format));
      if (!offered.includes(fixture.id)) throw Error(`Published converter does not offer ${fixture.id}; offered formats: ${offered.join(', ')}`);
      await converter.locator(`button[data-format="${fixture.id}"]`).click();
    }
    if (fixture.width) {
      await converter.locator('#picture-width').fill(String(fixture.width));
      await converter.locator('#picture-height').fill(String(fixture.height));
    }
    const chooser = converter.waitForEvent('filechooser');
    await converter.locator('#pick').click();
    await (await chooser).setFiles(fileURLToPath(new URL(`../fixtures/process-next-converters/${fixture.file}`, import.meta.url)));
    if (fixture.id === 'ifc') {
      await expect(converter.locator('#ifc-catalog input[type=checkbox]')).toHaveCount(2);
      await converter.locator('#ifc-catalog input[type=checkbox]').last().uncheck();
      await converter.locator('#ifc-catalog button.primary').click();
    }
    const result = converter.locator('#result');
    await expect(result).toBeVisible();
    if (candidateRoot) {
      await expect(result).not.toContainText(/grid cell/i);
      await result.locator('#download-target').selectOption(candidateTarget);
    }
    // The public site can restyle this control independently of the engine.
    // Keep the old published markup supported while CDN revisions coexist.
    const downloadLevel = result.locator('.level button:is(.converter-download, .primary)');
    await expect(downloadLevel).toHaveCount(1);
    const downloaded = converter.waitForEvent('download');
    await downloadLevel.click();
    const download = await downloaded;
    const downloadedPath = testInfo.outputPath(`${fixture.id}.json`);
    await download.saveAs(downloadedPath);
    const bytes = readFileSync(downloadedPath), document = JSON.parse(bytes);
    report.download = { name: download.suggestedFilename(), sha256: hash(bytes), bytes: bytes.length,
      converterVersion: document.card_version, modelVersion: document.model_version };
    persist();
    await testInfo.attach(download.suggestedFilename(), { body: bytes, contentType: 'application/json' });
    expect(document.kind).toBe('space');
    expect(document.payload.config.spaces).toHaveLength(1);
    const source = document.payload.config.spaces[0], sourceMarkers = document.payload.config.markers ?? [];
    if (candidateRoot) {
      const args = ['scripts/sh3d-convert/cli.mjs', '--format', fixture.id, '--target', candidateTarget, '--now', document.created_at];
      if (fixture.width) args.push('--width', String(fixture.width), '--height', String(fixture.height));
      const input = fileURLToPath(new URL(`../fixtures/process-next-converters/${fixture.file}`, import.meta.url));
      const cli = JSON.parse(execFileSync(process.execPath, [...args, input], { cwd: candidateRoot, encoding: 'utf8' }));
      expect(document).toEqual(cli.find(item => item.payload.config.spaces[0].id === source.id));
      expect(source.cell_cm).toBe(1);
      expect(source.coordinate_version).toBe(candidateTarget === 'current' ? 1 : undefined);
      report.matchesCli = true;
    }
    expect(source.title).toBe(fixture.space);
    expect(roomNames(source)).toEqual([...fixture.rooms].sort());
    expect(values(source.openings, 'type')).toEqual([...fixture.openings].sort());
    expect(sourceMarkers).toHaveLength(fixture.markers);
    if (fixture.id === 'sh3d') expect(source.wall_segments).toHaveLength(7);
    if (fixture.id === 'easy') {
      expect(source.decor.some(item => item.kind === 'furniture')).toBe(true);
      expect(sourceMarkers.find(item => item.binding === 'entity:light.strip')).toMatchObject({
        is_light: true, glow_radius_cm: 150, glow_color: { c: '#aabbcc' },
      });
    }
    if (fixture.id === 'picture') {
      expect(source.decor).toHaveLength(2);
      expect(sourceMarkers.find(item => item.name === 'Night script')).toMatchObject({ binding: 'virtual', tap_action: 'run', tap_target: 'script.night' });
      report.dimensions = { width: fixture.width, height: fixture.height };
    }
    await Promise.allSettled(pending); pageReport.resources = resources.sort((a, b) => a.url.localeCompare(b.url));
    await converter.screenshot({ path: testInfo.outputPath('published-result.png'), fullPage: true });
    report.phase = 'environment'; report.status = 'unavailable'; persist();
    await external.close(); external = null;

    report.phase = 'houseplan-import'; report.status = 'failed'; persist();
    const before = (await planConfig()).config;
    const { host, settings } = await openMaintenance(page);
    const previewed = previewReply(page);
    // Exactly the downloaded bytes, passed to the native file chooser unchanged.
    const dialog = await chooseBackup(page, host, settings, { name: download.suggestedFilename(), mimeType: 'application/json', buffer: bytes });
    const reply = await (await previewed).json();
    expect(reply.preview.kind).toBe('space');
    await expect(dialog).toContainText(download.suggestedFilename());
    await expect(dialog).toContainText(source.title);
    report.preview = { kind: reply.preview.kind, spaceTitle: reply.preview.space_title, missingAreas: reply.preview.missing_areas, bindings: reply.preview.bindings,
      openingRepairs: reply.preview.opening_repairs, referenceReport: reply.preview.reference_report };
    const confirmation = field(dialog, 'backup-confirm-missing');
    if (await confirmation.count() && await confirmation.isVisible()) await confirmation.check();
    await expect(dialog.locator(HP.dialogConfirm).first()).toBeEnabled();
    await dialog.locator(HP.dialogConfirm).first().click();
    await expect(host.locator(hp('toast', { id: 'backup.space_done' }))).toBeVisible();
    const imported = (await planConfig()).config;
    const added = imported.spaces.filter(space => !before.spaces.some(old => old.id === space.id));
    expect(added).toHaveLength(1);
    const space = added[0];
    const markers = imported.markers.filter(marker => marker.space === space.id);
    report.imported = { space: space.id, rooms: space.rooms?.length ?? 0, markers: markers.length,
      openings: space.openings?.length ?? 0, decor: space.decor?.length ?? 0 };
    persist();
    await testInfo.attach('accepted-space.json', { body: Buffer.from(JSON.stringify({ space, markers }, null, 2)), contentType: 'application/json' });
    expect(reply.preview.space_title).toBeTruthy();
    expect(space.title).toBe(reply.preview.space_title);
    expect(roomNames(space)).toEqual(roomNames(source));
    expect(values(space.openings, 'type')).toEqual(values(source.openings, 'type'));
    expect(values(space.decor, 'kind')).toEqual(values(source.decor, 'kind'));
    expect(values(markers, 'binding')).toEqual(values(sourceMarkers, 'binding'));
    if (candidateRoot) {
      report.geometryMm = assertGeometry(space, source);
      const savedLayout = (await planLayout()).layout;
      // Import gives the portable objects new local IDs. Compare the positioned
      // marker multiset including identity/display and coordinates, not keys.
      const positions = (rows, layout) => rows.map(marker => {
        const pos = layout[marker.id];
        expect(pos, `placement for ${marker.id}`).toBeTruthy();
        return JSON.stringify([marker.binding, marker.name ?? null, marker.icon ?? null,
          Math.round(pos.x * 240000), Math.round(pos.y * 240000)]);
      }).sort();
      expect(positions(markers, savedLayout)).toEqual(positions(sourceMarkers, document.payload.layout));
    }
    await reopenConvertedSpace(page, host, space, markers);
    const persisted = (await planConfig()).config;
    expect(persisted.spaces.find(item => item.id === space.id)).toEqual(space);
    expect(persisted.markers.filter(item => item.space === space.id)).toEqual(markers);
    for (const room of space.rooms ?? []) await expect(host.locator(hp('room', { id: room.id })).first()).toBeAttached();
    for (const opening of space.openings ?? []) await expect(host.locator(hp('opening', { id: opening.id })).first()).toBeVisible();
    for (const marker of markers) {
      const strip = space.led_strips?.find(item => item.marker === marker.id && item.active !== false);
      if (!strip) {
        await expect(host.locator(hp('device', { id: marker.id })).first()).toBeVisible();
        continue;
      }
      // SVG path bounds exclude the stroke: a painted vertical line has width 0.
      // Check its actual ink rather than the transparent interaction proxy.
      const ink = host.locator(`[data-led-strip="${strip.id}"] .led-core`);
      await expect.poll(() => ink.evaluate(path => {
        const style = getComputedStyle(path);
        if (!path.isConnected || !path.getScreenCTM() || !(path.getTotalLength() > 0)
            || style.stroke === 'none' || style.stroke === 'transparent'
            || !(parseFloat(style.strokeWidth) > 0) || !(Number(style.strokeOpacity) > 0)) return false;
        for (let node = path; node; node = node.parentElement) {
          const s = getComputedStyle(node);
          if (s.display === 'none' || s.visibility !== 'visible' || !(Number(s.opacity) > 0)) return false;
        }
        return true;
      })).toBe(true);
    }
    if(fixture.id==='ifc')report.edits=await editIfcSpace(page,host,space,testInfo);
    else if (candidateRoot) {
      const edited = await renameCandidateSpace(page, host, space, markers);
      expect(edited.title).toBe(space.title + ' — edited');
      assertGeometry(edited, space);
      report.edits = { title: true, reload: true };
    }
    await evidence(testInfo, page, `converter-${fixture.id}-reopened`);
    report.phase = 'complete'; report.status = 'passed';
  } catch (error) {
    report.error = error.message;
    throw error;
  } finally {
    report.finishedAt = new Date().toISOString();
    persist();
    // A runner timeout may already have disposed this context. Preserve the
    // original phase/error before cleanup, instead of losing the whole report.
    try { await external?.close(); } catch (error) { report.cleanupError = error.message; }
    persist();
    await testInfo.attach('converter-result', { body: Buffer.from(JSON.stringify(report, null, 2)), contentType: 'application/json' });
  }
});
