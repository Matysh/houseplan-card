// Share the exact, explicitly authored fixture boundary with the kernel tests.
import { currentGraphFixture } from '../../test/helpers/graph-fixture.mjs';

export { currentGraphFixture, editGraphFixture } from '../../test/helpers/graph-fixture.mjs';

/** For a scenario that authors its plan inside the page: Optimize refuses a plan without the graph (#1975). */
export const exposeCurrentGraph = page => page.exposeFunction('__currentGraph', currentGraphFixture);

/** Stores the page's authored demo plan the way a server keeps it now. */
export async function adoptCurrentGraph(page) {
  const config = currentGraphFixture(await page.evaluate(() => structuredClone(window.__card._serverCfg)));
  await page.evaluate(async config => {
    const hp = window.__hpTest;
    await hp.waitForWrites(); await hp.setServerConfig(config); await hp.waitForWrites();
  }, config);
}
