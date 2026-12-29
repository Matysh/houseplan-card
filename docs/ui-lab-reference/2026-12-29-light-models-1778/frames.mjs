// Frames of the #1778 prototype: node frames.mjs <night|day|2d|edit|strip|phone> <output directory>. Needs a running UI Lab and Playwright.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const part = process.argv[2], out = process.argv[3], phone = part === 'phone';
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await (await browser.newContext({ viewport: phone ? { width: 390, height: 780 } : { width: 1100, height: 680 }, deviceScaleFactor: 2, bypassCSP: true, hasTouch: phone, isMobile: phone })).newPage();
await page.goto('http://localhost:8891/');
await page.waitForFunction(() => window.__lab?.card?._plan3dHost?.canvas?.hasAttribute('data-hp-plan-3d-ready'), null, { timeout: 60000 });
await page.waitForTimeout(1500);
const act = (...a) => page.evaluate(a => window.__lamps.act(...a), a);
const shot = async n => { await page.waitForTimeout(600); await page.screenshot({ path: `${out}/${n}.png`, timeout: 60000 }); };
const hide = () => page.evaluate(() => { document.querySelector('#lamp-panel').style.visibility = 'hidden'; });
const signals = async () => { await act('signal', 'alarm', 'table'); await act('signal', 'unavailable', 'floor'); await act('signal', 'alarm', 'desk'); };
const devices = async () => { await page.evaluate(() => window.__lab.card._setMode('devices')); await page.waitForTimeout(1500); };
const form = async (sel, value) => { await page.locator(sel).dblclick(); await page.waitForTimeout(500); await page.getByText('Отображение на плане', { exact: true }).first().click(); await page.waitForTimeout(300); if (value) { await page.locator(`.light-representation input[value=${value}]`).click({ force: true }); await page.waitForTimeout(700); } };
if (part === 'night') { await hide(); await shot('01-noch'); await signals(); await act('look', 'shimmer'); await shot('02-trevoga-mercanie'); await act('look', 'badge'); await shot('03-trevoga-znachok'); await act('look', 'both'); await shot('04-trevoga-vmeste'); }
if (part === 'day') { await hide(); await act('power', 'off', 'all'); await act('time', 'day'); await signals(); await shot('05-den-svet-vyklyuchen'); await act('still', true); await shot('06-umenshennoe-dvizhenie'); }
if (part === '2d') { await hide(); await page.evaluate(() => window.__lab.card._toggle3dView()); await page.waitForTimeout(2000); await signals(); await act('view2d', 'icon'); await shot('07-2d-so-znachkom'); await act('view2d', 'bare'); await shot('08-2d-bez-znachka'); }
if (part === 'edit') { await devices(); await page.waitForTimeout(5000); const b = await page.locator('[data-hp="lamp-hit"][data-id="lab_lamp_desk"]').boundingBox(); for (let i = 0; i < 8 && !(await page.evaluate(() => window.__lab.card._selId)); i++) { console.log('click', i + 1); await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2); await page.waitForTimeout(1500); } await shot('09-ustroystva');
  await form('[data-hp="device"][data-id="lab_lamp_bedside"]'); await shot('10-predstavlenie'); await page.locator('.light-representation input[value=model]').click({ force: true }); await shot('11-vybor-modeli'); }
if (part === "strip") { await devices(); await page.waitForTimeout(2500); await form(`[data-hp="lamp-hit"][data-id="lab_lamp_floor"]`, "strip"); await page.waitForTimeout(1500); await shot("strip"); const f = () => page.evaluate(() => window.__lab.card._lightModels.viewOf("lab_lamp_floor")); console.log(await f()); await page.getByText("Отмена", { exact: true }).last().click({ timeout: 3000 }).catch(() => console.log("no cancel")); await page.waitForTimeout(500); console.log(await f()); }
if (part === 'phone') { await page.evaluate(() => window.__lab.card._setMode('devices')); await page.waitForTimeout(3500); const b = await page.locator('[data-hp="lamp-hit"][data-id="lab_lamp_spot_2"]').boundingBox(); await page.touchscreen.tap(b.x + b.width / 2 + 5, b.y + b.height / 2 + 5); await shot('12-telefon-spot'); await page.evaluate(() => window.__lab.card._selId && 0); await page.evaluate(() => window.__lab.card._setMode('view')); await page.waitForTimeout(2000); await page.locator('#lamp-toggle').tap(); await signals(); await shot('13-telefon-panel'); }
await browser.close(); console.log(part, 'ok');
