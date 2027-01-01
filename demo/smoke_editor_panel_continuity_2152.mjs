import { check, finish } from './serve.mjs';
import { startIsoPaintScene, settleIsoPaint } from './helpers/iso-paint-scene.mjs';

const {page,browser} = await startIsoPaintScene({editableFinishes:true, width:1440, height:880,
  reducedMotion:'no-preference'});
const facts = [];
const tab = mode => page.locator(`houseplan-card [data-mode="${mode}"]`).first();
const settle = async mode => {
  await page.waitForFunction(mode => {
    const card = window.__isoPaint;
    return !card._modeTransitionBusy && (mode === 'paint' ? card._editorSessions.id === 'paint'
      : card._mode === mode && !card._editorSessions.session);
  },mode);
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
};

try {
  await tab('paint').click();
  await settle('paint');
  await settleIsoPaint(page);
  for (const editor of ['plan','devices','decor']) {
    for (const to of [editor,'paint']) {
      const from = to === 'paint' ? editor : 'paint';
      await page.evaluate(() => {
        const card = window.__isoPaint;
        const measure = () => {
          const panels = [...card.renderRoot.querySelectorAll('.hp-properties')];
          const visible = panels.map(element => {
            const rect = element.getBoundingClientRect(), style = getComputedStyle(element);
            return {left:rect.left, width:rect.width, visible:style.visibility==='visible'
              && style.display!=='none' && Number(style.opacity)>.01 && rect.width>0 && rect.height>0};
          }).filter(panel => panel.visible);
          const stage = card._stageEl?.getBoundingClientRect();
          return {panels:visible, stage:stage?.width};
        };
        const before = measure(), frames = [];
        let active = true;
        const sample = () => { if (active) { frames.push(measure()); requestAnimationFrame(sample); } };
        requestAnimationFrame(sample);
        window.finishEditorTrace = () => { active = false; return {before,frames,after:measure()}; };
      });
      await tab(to).click();
      await settle(to);
      const {before,after,frames} = await page.evaluate(() => window.finishEditorTrace());
      const ref = before.panels[0];
      const same = frame => !!ref && !!frame.stage && frame.panels.some(panel =>
        Math.abs(panel.left-ref.left)<1 && Math.abs(panel.width-ref.width)<1)
        && Math.abs(frame.stage-before.stage)<1;
      const hidden = frames.filter(frame => !frame.panels.length).length;
      const displaced = frames.filter(frame => !same(frame)).length;
      check(`${from} to ${to} keeps the inspector and stage fixed`,
        hidden===0 && displaced===0 && same(after));
      facts.push({from,to,frames:frames.length,hidden,displaced,before,after});
    }
  }
  console.log(JSON.stringify(facts));
  await finish(browser);
} catch (error) {
  await browser.close();
  throw error;
}
