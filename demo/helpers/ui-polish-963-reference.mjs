import {createHash} from 'node:crypto';
import {existsSync,mkdirSync,mkdtempSync,readFileSync,realpathSync,renameSync,rmSync} from 'node:fs';
import {resolve} from 'node:path';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {installHpTestOnPage} from './hp-test.mjs';
import {ensureHarnessEditorRuntime} from '../editor-runtime-compat.mjs';
import {installUiPolish963Fixture} from './ui-polish-963-fixture.mjs';
import {watchPage} from '../serve.mjs';

export const UI_963_BASE = '33a364d82e83963c8dc5bc961ea8f8025cb0a067';
function referenceAvailable(cwd) {
  const options={cwd,encoding:'utf8',timeout:60000,stdio:['pipe','pipe','ignore']};
  try {
    const objects=execFileSync('git',['ls-tree','-r','--format=%(objectname)',UI_963_BASE,'--','dist'],options).trim();
    if(!objects)return false;
    const types=execFileSync('git',['cat-file','--batch-check=%(objecttype)'],
      {...options,input:objects+'\n'}).trim().split('\n');
    return types.every(type=>type==='blob');
  } catch {return false;}
}

/** An incomplete checkout can have the commit and trees without the actual dist blobs. */
export function ui963ReferenceRepository(cwd=fileURLToPath(new URL('../../',import.meta.url))) {
  if(referenceAvailable(cwd))return cwd;
  const cacheRoot=resolve(cwd,'artifacts/process-next');
  const cache=resolve(cacheRoot,'ui-963-reference.git');
  if(existsSync(cache)&&referenceAvailable(cache))return cache;
  const remote=execFileSync('git',['remote','get-url','origin'],{cwd,encoding:'utf8',timeout:60000}).trim();
  mkdirSync(cacheRoot,{recursive:true});
  const download=mkdtempSync(resolve(realpathSync(cacheRoot),'ui-963-reference-'));
  const options={cwd:download,encoding:'utf8',timeout:60000};
  let usePrivateDownload=false;
  try {
    console.log('Fetching pinned public #963 reference commit and assets '+UI_963_BASE);
    execFileSync('git',['init','--bare','--quiet'],options);
    execFileSync('git',['fetch','--no-tags','--depth=1',remote,UI_963_BASE],options);
    if(!referenceAvailable(download))throw Error('Missing dist assets for pinned #963 reference '+UI_963_BASE);
    // Each reader fetches privately. Publish only a complete store, with one atomic rename.
    try {
      renameSync(download,cache);
      return cache;
    } catch {
      if(existsSync(cache)&&referenceAvailable(cache))return cache;
      usePrivateDownload=true;
      return download;
    }
  } finally {
    if(!usePrivateDownload)rmSync(download,{recursive:true,force:true});
  }
}
const directory = fileURLToPath(new URL('../../docs/design/963-ui-polish/approved-2026-10-19/',import.meta.url));
const verified = (file,hash) => {
  const bytes=readFileSync(directory+file);
  if(createHash('sha256').update(bytes).digest('hex')!==hash)throw Error('Frozen #963 source changed: '+file);
  return bytes.toString('utf8');
};
export function ui963ApprovedSources() {
  return {
    app:verified('app.mjs','32fb18a3733bf445f76bc06af72cf2eb6f7eda5f28ef30aa3fded55b68f04bc3'),
    css:verified('houseplan-card.css','0774b13e574604fc0137e608fb01736da053ed722f8c1d886c8eafcb959f5c4b'),
  };
}
export async function prepareUi963Page(page,url,options) {
  await page.goto(url+'/product.html');
  await page.waitForFunction(()=>window.__card?._booting===false&&window.__card?._devices?.length>0);
  if(!await page.evaluate(ensureHarnessEditorRuntime))throw Error('Editor preload failed');
  await installHpTestOnPage(page);await installUiPolish963Fixture(page,options);
}
/** Serves the original public Git bundle plus exact frozen prototype, never current implementation CSS. */
export async function createUi963Reference(fixture) {
  const cwd=ui963ReferenceRepository();
  const source=ui963ApprovedSources(), page=watchPage(await fixture.context.newPage());
  const files=new Set(execFileSync('git',['ls-tree','-r','--name-only',UI_963_BASE,'--','dist'],{cwd,encoding:'utf8'}).trim().split('\n').map(f=>f.slice(5)));
  const cache=new Map();
  await page.route('**/assets/**',async route=>{
    const name=decodeURIComponent(new URL(route.request().url()).pathname).slice('/assets/'.length);
    if(files.has(name)) {
      if(!cache.has(name))cache.set(name,execFileSync('git',['show',`${UI_963_BASE}:dist/${name}`],{cwd,maxBuffer:32*1024*1024}));
      return route.fulfill({status:200,contentType:name.endsWith('.json')?'application/json':'text/javascript',body:cache.get(name)});
    }
    if(/\.(?:js|json)$/.test(name)&&name!=='icons.js')throw Error('Unknown original bundle asset: '+name);
    return route.continue();
  });
  await prepareUi963Page(page,fixture.url,{archived:true});
  const start=source.app.indexOf('  // Local prototype: the header\'s right-hand actions');
  const end=source.app.indexOf('  const apply = () => {',start);
  if(start<0||end<0)throw Error('Frozen prototype boundary missing');
  await page.addScriptTag({content:`(()=>{const card=window.__card;const enabled={checked:true};${source.app.slice(start,end)}\nsyncSidebarGroups();})();`});
  await page.evaluate(css=>{const style=document.createElement('style');style.textContent=css;window.__card.shadowRoot.append(style);},source.css);
  return page;
}
