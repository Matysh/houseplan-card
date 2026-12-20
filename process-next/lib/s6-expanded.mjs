import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { planRequirements } from './task-selection.mjs';
import { runnerEnvironment } from './runner.mjs';
import { s6PlanIdentity, s6StepIdentity } from './s6-budget.mjs';
import { ENVIRONMENT_FAILURE } from '../../scripts/browser-attestation.mjs';

// Probe prerequisites, never the product. Only a recognized missing
// prerequisite can select the reserve; unexpected probe errors fail closed.
export function expandedPrerequisite(plan, root) {
  if (process.platform !== 'linux') return 'Нужна подготовленная локальная среда Linux/WSL.';
  try { command(root,'flock',['--version']); }
  catch (error) { if (error.code === 'ENOENT') return 'В локальной среде отсутствует flock.'; throw error; }
  const unavailable = plan.steps.find(step=>!step.command && !step.diagnostic && !step.s6Optional);
  if (unavailable) return `Локально недоступен обязательный шаг ${unavailable.id}: ${unavailable.unavailable ?? 'нет команды'}.`;
  const nodeMajor = readFileSync(join(root, '.nvmrc'), 'utf8').trim().replace(/^v/, '').split('.')[0];
  if (process.versions.node.split('.')[0] !== nodeMajor) return `Нужен Node.js ${nodeMajor} из .nvmrc.`;
  if (plan.steps.some(step => ['product-build','test-build'].includes(step.id))
      && !existsSync(join(root, 'node_modules', 'typescript', 'bin', 'tsc'))) return 'Не установлены зависимости сборки (TypeScript).';
  const {needsPython,needsBackend} = planRequirements(plan);
  if (needsPython) {
    let version;
    try { version = command(root,'python3', ['--version']); }
    catch (error) { if (error.code === 'ENOENT') return 'Не найден python3.'; throw error; }
    const expected = readFileSync(join(root, '.python-version'), 'utf8').trim();
    const installed = version.trim().slice('Python '.length);
    if (installed !== expected && !installed.startsWith(expected + '.'))
      return `Нужен Python ${expected} из .python-version.`;
    if (needsBackend && command(root,'python3', ['-c', 'import importlib.util; print(int(importlib.util.find_spec("pytest") is not None))']).trim() === '0')
      return 'В активном Python нет pytest.';
  }
  return null;
}

function command(root,file,args) {
  return execFileSync(file,args,{cwd:root,encoding:'utf8',timeout:30_000,
    env:{...process.env,FORCE_COLOR:'0',NO_COLOR:'1'},stdio:['ignore','pipe','pipe']});
}

export function expandedBrowserPrerequisite(plan,root,{execute=command}={}) {
  if (planRequirements(plan).needsBrowser) {
    if (!existsSync(join(root,'node_modules','playwright','package.json'))) return 'Не установлен Playwright.';
    try { execute(root,process.execPath,['scripts/browser-attestation.mjs']); }
    catch (error) {
      if (String(error.stderr ?? '').includes(ENVIRONMENT_FAILURE)) return 'Локальный браузер не прошёл аттестацию стандартного запуска.';
      throw error;
    }
  }
  return null;
}

export function matchingExpandedLocalReport(report, plan, sha) {
  if (report?.schema !== 1 || !report.id || !report.finishedAt || report.status !== 'passed'
      || report.event !== 'task' || report.issue !== plan.issue || report.materialSha !== sha || report.materialClean !== true
      || report.s6Plan !== s6PlanIdentity(plan) || !Array.isArray(report.results)
      || s6StepIdentity(report.results) !== s6StepIdentity(plan.steps)) return false;
  const environment = runnerEnvironment({});
  if (!Object.entries(environment).every(([key, value]) => report.environment?.[key] === value)) return false;
  const results = new Map(report.results.map(row => [row.id, row.status]));
  const mandatory = plan.steps.filter(step => !step.diagnostic && !step.s6Optional);
  return mandatory.length > 0 && mandatory.every(step => ['passed','reused'].includes(results.get(step.id)));
}
