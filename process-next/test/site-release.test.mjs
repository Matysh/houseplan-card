import test from 'node:test';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { preparePublicationArtifacts } from '../lib/release-preparation.mjs';
import { appendSiteReleaseNotes, COMMUNITY_LINE, SITE_RELEASE_NOTES, siteReleasePaths, siteReleasePublication } from '../lib/site-release.mjs';
import { digest, outputIdentity } from '../lib/storage.mjs';
import { verifySiteArtifactVersions } from '../lib/site-artifact-versions.mjs';

const sha = 'a'.repeat(40), version = '1.86.0', tag = 'v'+version;
function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'hp-site-release-test-'));
  t.after(() => rmSync(root, { recursive:true, force:true }));
  const paths = siteReleasePaths(sha, version);
  const write = (name, bytes) => {
    const path = join(root, name);
    mkdirSync(dirname(path), { recursive:true }); writeFileSync(path, bytes);
    return { name: name.split('/').at(-1), bytes: Buffer.byteLength(bytes), sha256:digest(bytes) };
  };
  const zip = 'artifacts/houseplan.zip', standalone = 'artifacts/houseplan-card.js';
  const zipBytes = files => execFileSync('python3', ['-c',
    'import io,json,sys,zipfile; b=io.BytesIO(); z=zipfile.ZipFile(b,"w"); [z.writestr(n,v) for n,v in json.load(sys.stdin).items()]; z.close(); sys.stdout.buffer.write(b.getvalue())'],
    { input: JSON.stringify(files) });
  const hacsFiles = { 'manifest.json': JSON.stringify({version}),
    'frontend/houseplan-assets.json': JSON.stringify({fingerprint:'f'.repeat(64)}) };
  const wheelFiles = { 'houseplan_core/distribution.json': JSON.stringify({version,product_version:version}),
    ['houseplan_core-'+version+'.dist-info/METADATA']: 'Name: houseplan-core\nVersion: '+version+'\n' };
  const editorFiles = { 'houseplan-standalone-manifest.json': JSON.stringify({
    version, product:'houseplan-standalone',schema:1,source:{commit:sha,fingerprint:'f'.repeat(64),dirty:false}}) };
  const hacs = write(zip, zipBytes(hacsFiles));
  const packageResult = { version, sourceSha:sha, zip, standalone, artifactDigest:hacs.sha256,
    standaloneDigest:write(standalone, 'checked HACS entry').sha256 };
  const manifest = { schema:1, version, tag, sourceSha:sha, sourceFingerprint:'f'.repeat(64),
    compatibility:{ modelVersion:11, spaceExportVersion:3, houseExportVersion:4,
      houseRequiredApi:{house_transfer_api:1}, houseOptionalApi:{furniture_workstation_api:1},
      python:'>=3.14', firstStableWithHouseImport:'1.86.0' },
    assets:[write(paths.outputs[0], zipBytes(wheelFiles)), write(paths.outputs[1], zipBytes(editorFiles)), hacs] };
  const candidate = { kind:'stable', sha, tag, membership:{schema:1, candidate:sha, base:null,
    issues:[{number:1465, commits:[sha]}]}, runner:{} };
  const bind = () => {
    write(paths.outputs[2], JSON.stringify(manifest));
    candidate.runner.siteReleaseOutputHash = outputIdentity(root, paths.outputs).hash;
  };
  bind();
  return { root, paths, manifest, candidate, packageResult, write, bind,
    hacsBytes:zipBytes(hacsFiles), zipBytes,
    replaceArtifact(index, member, change) {
      const files = [wheelFiles,editorFiles,hacsFiles][index];
      files[member] = change(files[member]);
      const path = index === 2 ? zip : paths.outputs[index];
      manifest.assets[index] = write(path,zipBytes(files));
      if(index===2)packageResult.artifactDigest=manifest.assets[index].sha256;
      bind();
    },
    read: () => siteReleasePublication(root,candidate,packageResult) };
}

test('ordinary stable publishes its exact checked pair and metadata without changing HACS', t => {
  const f = fixture(t);
  const [wheel, editor, facts] = f.read().assets;
  assert.deepEqual([wheel.name,editor.name,facts.name], [f.paths.wheel,f.paths.editor,f.paths.manifest]);
  const body = 'Authored RU and EN, unmodified.';
  const published = appendSiteReleaseNotes(body,f.manifest);
  assert.ok(published.startsWith(body + '\n\n' + SITE_RELEASE_NOTES));
  assert.match(published, /house ZIP: 4/);
  // #1982: added by the build after the author's text, once per release and in both languages.
  assert.equal(published.split(COMMUNITY_LINE).length, 2); assert.ok(!body.includes('t.me/ha_houseplan'));
  assert.match(COMMUNITY_LINE, /RU\.[\s\S]*t\.me\/ha_houseplan[\s\S]*EN\.[\s\S]*please star/);
  assert.match(published, new RegExp('/blob/'+sha+'/docs/CORE-HOST.md#compatibility-and-versioning'));
  const publish = () => preparePublicationArtifacts(f);
  const original = readFileSync(join(f.root,f.packageResult.zip));
  const a = publish(), b = publish();
  assert.deepEqual(a,b);
  assert.deepEqual(readFileSync(join(f.root,f.packageResult.zip)),original);
  const sums = readFileSync(a.at(-1).path,'utf8');
  for (const {name,expectedDigest} of a.slice(0,-1)) assert.ok(sums.includes(expectedDigest+'  '+name));
});

test('a wrong version, source, hash, HACS stamp, or missing output cannot publish', t => {
  const f = fixture(t);
  const hash = f.candidate.runner.siteReleaseOutputHash;
  delete f.candidate.runner.siteReleaseOutputHash;
  assert.throws(f.read,/missing or changed/);
  f.candidate.runner.siteReleaseOutputHash = hash;
  f.manifest.version = '1.86.1'; f.bind();
  assert.throws(f.read,/does not identify/);
  f.manifest.version = version; f.manifest.sourceSha = 'b'.repeat(40); f.bind();
  assert.throws(f.read,/does not identify/);
  f.manifest.sourceSha = sha; f.bind();
  f.write(f.packageResult.zip, 'different HACS');
  assert.throws(f.read,/verified bytes: houseplan.zip/);
  f.write(f.packageResult.zip, f.hacsBytes);
  f.write(f.paths.outputs[0], 'different wheel');
  assert.throws(f.read,/missing or changed/);
  rmSync(join(f.root,f.paths.outputs[1]));
  assert.throws(f.read,/missing or changed/);
});

test('beta and hotfix do not consume a site pair', t => {
  const f = fixture(t);
  delete f.candidate.runner.siteReleaseOutputHash;
  for (const kind of ['beta', 'hotfix']) {
    f.candidate.kind = kind;
    const names = preparePublicationArtifacts(f).map(asset=>asset.name);
    assert.deepEqual(names,['houseplan.zip','houseplan-card.js','RELEASE-MEMBERSHIP.json','SHA256SUMS']);
  }
});

test('publish rereads internal wheel, HA and standalone versions even with refreshed hashes', t => {
  const cases = [
    [0,'houseplan_core/distribution.json', raw=>JSON.stringify({...JSON.parse(raw),product_version:'1.86.1'})],
    [0,'houseplan_core/distribution.json', raw=>JSON.stringify({...JSON.parse(raw),version:'1.86.1'})],
    [0,'houseplan_core-'+version+'.dist-info/METADATA',raw=>raw.replace('Version: '+version,'Version: 1.86.1')],
    [2,'manifest.json',()=>JSON.stringify({version:'1.86.1'})],
    [1,'houseplan-standalone-manifest.json',raw=>JSON.stringify({...JSON.parse(raw),version:'1.86.1'})],
  ];
  for(const [index,member,change] of cases) {
    const f=fixture(t);
    f.replaceArtifact(index,member,change);
    assert.throws(f.read,/versions must match/);
  }
});

test('publish refuses a standalone build identity inconsistent with its release receipt', t => {
  const f=fixture(t);
  f.replaceArtifact(1,'houseplan-standalone-manifest.json',raw=>{
    const value=JSON.parse(raw);value.source.commit='b'.repeat(40);return JSON.stringify(value);
  });
  assert.throws(f.read,/source identity must match/);
});

test('artifact versions accept product beta.2 and PEP 440 b2 but reject a different beta', t => {
  const f=fixture(t), productVersion='2.0.0-beta.2', wheelVersion='2.0.0b2';
  const files = {
    'houseplan_core/distribution.json': JSON.stringify({product_version:productVersion,version:wheelVersion}),
    'houseplan_core-2.0.0b2.dist-info/METADATA': 'Name: houseplan-core\nVersion: '+wheelVersion+'\n',
  };
  const wheel=join(f.root,'beta.whl'), editor=join(f.root,'beta.zip'), hacs=join(f.root,'hacs.zip');
  f.write('beta.whl',f.zipBytes(files));
  f.write('hacs.zip',f.zipBytes({'manifest.json':JSON.stringify({version:productVersion}),
    'frontend/houseplan-assets.json':JSON.stringify({fingerprint:'f'.repeat(64)})}));
  f.write('beta.zip',f.zipBytes({'houseplan-standalone-manifest.json':JSON.stringify({
    version:productVersion,product:'houseplan-standalone',schema:1,
    source:{commit:sha,fingerprint:'f'.repeat(64),dirty:false}})}));
  const check=()=>verifySiteArtifactVersions({wheel,editor,hacs,version:productVersion,sha,fingerprint:'f'.repeat(64)});
  assert.doesNotThrow(check);
  files['houseplan_core-2.0.0b2.dist-info/METADATA']='Name: houseplan-core\nVersion: 2.0.0b3\n';
  f.write('beta.whl',f.zipBytes(files));
  assert.throws(check,/versions must match/);
});
