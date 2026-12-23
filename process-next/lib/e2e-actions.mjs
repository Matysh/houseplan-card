// Which files of the companion's `actions` suite a beta runs (#1922): one file
// per kind of plan object, chosen by what changed since the last published
// release. The nightly and stable run all of them.
import { execFileSync } from 'node:child_process';
import { ACTION_FILES } from '../catalog/selections.mjs';
import { domainsOf } from './task-selection.mjs';

const ALL = Object.freeze(ACTION_FILES.map(row => row.file));
/** What the user's plan is made of: the card, the integration and their data files. */
const product = path => /^src\/|^assets\/|^custom_components\/houseplan\//.test(path)
  && !/\/translations\/|^custom_components\/houseplan\/(?:manifest|strings)\.json$|\/frontend\/|\.md$|\.d\.ts$/.test(path);

/** Areas with a page of their own that no plan object depends on. */
const ELSEWHERE = ['climate', 'summary', 'vacuum', 'zigbee', 'radar', 'pdf', 'i18n'];
/** Areas every object goes through, whatever else a path belongs to. */
const EVERYWHERE = ['shared', 'storage', 'history', 'runtime'];

/**
 * Files for a list of changed paths. A path of one kind of object adds that
 * kind's file, also when it is its editor. A path that every object goes
 * through, or that belongs to no kind, adds all. No product change adds nothing.
 */
export function actionFilesFor(changedFiles) {
  const chosen = new Set();
  for (const path of changedFiles.filter(product)) {
    const domains = domainsOf(path);
    const own = ACTION_FILES.filter(row => row.domains.some(domain => domains.includes(domain))).map(row => row.file);
    const known = own.length || domains.some(domain => ELSEWHERE.includes(domain));
    for (const file of !known || domains.some(domain => EVERYWHERE.includes(domain)) ? ALL : own) chosen.add(file);
  }
  return ALL.filter(file => chosen.has(file));
}

/** Paths changed since the last published release that HEAD contains; null when git cannot tell. */
export function changedSinceRelease(root, version) {
  const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 64 * 1024 * 1024 });
  try {
    const own = version ? [`--exclude=v${version.replace(/^v/, '')}`] : [];
    const tag = git('describe', '--tags', '--abbrev=0', '--match=v[0-9]*', ...own, 'HEAD').trim();
    return { tag, files: git('diff', '--name-only', '--no-renames', '-z', tag, 'HEAD').split('\0').filter(Boolean) };
  } catch { return null; }
}

/** The beta's choice: unknown history runs everything. */
export function betaActionFiles(root, version) {
  const changed = changedSinceRelease(root, version);
  return changed ? actionFilesFor(changed.files) : ALL;
}
