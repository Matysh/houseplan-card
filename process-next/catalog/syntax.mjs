import { readFileSync } from 'node:fs';
import { extname } from 'node:path';
import { spawnSync } from 'node:child_process';
import { parseDocument } from 'yaml';
const files = process.argv.slice(2);
if (!files.length) throw Error('No changed tools selected');
// A broken file is recorded and the rest are still checked (#2002).
const failed = [];
const check = (label, body) => {
  try { body(); } catch (error) { failed.push(label); console.error(`${label}: ${error.message}`); }
};
const run = (cmd, args) => {
  const child = spawnSync(cmd, args, { stdio: 'inherit', shell: false });
  if (child.error) throw child.error;
  if (child.status !== 0) throw Error(`exit ${child.status ?? child.signal}`);
};
for (const file of files) check(file, () => {
  const extension = extname(file);
  if (['.mjs', '.js', '.cjs'].includes(extension)) run(process.execPath, ['--check', file]);
  else if (extension === '.py') run('python3', ['-c', 'import ast,sys; ast.parse(open(sys.argv[1],encoding="utf-8-sig").read(), filename=sys.argv[1])', file]);
  else if (extension === '.json') JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
  else if (['.yaml', '.yml'].includes(extension)) {
    const document = parseDocument(readFileSync(file, 'utf8'));
    if (document.errors.length) throw Error(`${document.errors.map(error => error.message).join('; ')}`);
  }
});
const converterEntry = 'scripts/sh3d-convert/geometry-entry.ts';
// This adapter is bundled from the browser TypeScript project. Checking its
// dependency graph as NodeNext rejects legitimate extensionless product imports.
if (files.includes(converterEntry) || files.includes('scripts/sh3d-convert/tsconfig.json'))
  check('scripts/sh3d-convert', () => run(process.execPath, ['node_modules/typescript/bin/tsc', '--noEmit', '--incremental', 'false',
    '-p', 'scripts/sh3d-convert/tsconfig.json']));
const typescript = files.filter(file => extname(file) === '.ts' && file !== converterEntry);
if (typescript.length) check('TypeScript', () => run(process.execPath, ['node_modules/typescript/bin/tsc', '--noEmit', '--skipLibCheck', '--target', 'es2022', '--module', 'nodenext', '--moduleResolution', 'nodenext', ...typescript]));
console.log(`Syntax/types: ${files.length} changed files${failed.length ? `, failed: ${failed.join(', ')}` : ''}`);
if (failed.length) process.exitCode = 1;
