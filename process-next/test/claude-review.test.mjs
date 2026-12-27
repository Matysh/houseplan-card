import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { runClaudeReview, ProviderFailure } from '../lib/claude-review.mjs';
import { reviewMcpHandler } from '../lib/review-mcp.mjs';
import { checkReserve } from '../templates/review-probe.mjs';
import { parse } from 'yaml';
import { REVIEW_MODEL, RESERVE_MODEL } from '../lib/review.mjs';

const report = { verdict: 'accept', summary: 'Consistent.', understanding: 'A simple change.',
  analysis: [], blockers: [], improvements: [], boundaries: 'Source analysis only.' };
const options = { context: {}, prepared: { system: 'Independent review', packet: { authorContext: 'Task facts' } },
  model: REVIEW_MODEL, maxTurns: 150, onProgress() {}, env: { PATH: process.env.PATH, GITHUB_TOKEN: 'repo-token', DEEPSEEK_API_KEY: 'deep-secret',
    ANTHROPIC_BASE_URL: 'untrusted', ANTHROPIC_AUTH_TOKEN: 'wrong', CLAUDE_CONFIG_DIR: 'untrusted', CLAUDE_CODE_OAUTH_TOKEN: 'fixture-oauth', ANTHROPIC_API_KEY: 'must-not-use' } };

function fakeClient({ submit = true, subtype = 'success', model = REVIEW_MODEL, status, prefix = '', reserve = false } = {}) {
  return (_command, args, settings) => {
    assert.equal(settings.env.ANTHROPIC_API_KEY, undefined);
    const { env } = settings;
    assert.equal(env.HOME, settings.cwd);
    for (const key of ['DEEPSEEK_API_KEY', 'GITHUB_TOKEN', 'CLAUDE_CONFIG_DIR']) assert.equal(env[key], undefined);
    assert.equal(env.CLAUDE_CODE_OAUTH_TOKEN, reserve ? undefined : 'fixture-oauth');
    assert.equal(env.ANTHROPIC_AUTH_TOKEN, reserve ? 'deep-secret' : undefined);
    assert.equal(env.ANTHROPIC_BASE_URL, reserve ? 'https://api.deepseek.com/anthropic' : undefined);
    assert.equal(args[args.indexOf('--model') + 1], reserve ? RESERVE_MODEL : REVIEW_MODEL);
    if (reserve) assert.equal(env.ANTHROPIC_MODEL, RESERVE_MODEL);
    assert.equal(args[args.indexOf('--tools') + 1], '');
    assert.equal(args.includes('--strict-mcp-config'), true);
    assert.doesNotMatch(JSON.stringify(args), /fixture-oauth|deep-secret|repo-token/);
    const child = new EventEmitter(); child.stdin = new PassThrough(); child.stdout = new PassThrough(); child.stderr = new PassThrough();
    child.kill = () => child.emit('close', 143);
    child.stdin.on('finish', () => {
      const mcp = JSON.parse(readFileSync(join(settings.cwd, 'mcp.json'), 'utf8')).mcpServers.review;
      if (submit) {
        const requests = [
          { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 'fixture', version: '1' } } },
          { jsonrpc: '2.0', method: 'notifications/initialized' },
          { jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'submit_review', arguments: report } },
        ];
        const output = execFileSync(mcp.command, mcp.args, { input: requests.map(JSON.stringify).join('\n') + '\n', encoding: 'utf8', windowsHide: true });
        assert.equal(JSON.parse(output.trim().split('\n').at(-1)).result.isError, undefined);
      }
      child.stderr.write('HTTP 429 deep-secret');
      child.stdout.write(prefix + JSON.stringify({ type: 'result', subtype, is_error: subtype !== 'success',
        result: 'HTTP 429 deep-secret', api_error_status: status, modelUsage: model ? { [model]: {} } : {}, num_turns: 2 }) + '\n');
      child.emit('close', 0);
    });
    return child;
  };
}

test('subscription client reaches the real stdio report tool without API billing or executable project tools', async () => {
  const result = await runClaudeReview({ ...options, spawnImpl: fakeClient() });
  assert.deepEqual(result.report, report); assert.equal(result.turns, 2);
});
test('missing report, failed client and unconfirmed Opus model never produce an accepted result', async () => {
  for (const value of [{ submit: false }, { subtype: 'error_max_turns' }, { model: 'claude-opus-5-5' }, { model: null }])
    await assert.rejects(runClaudeReview({ ...options, spawnImpl: fakeClient(value) }), /incomplete|requested review model/);
  await assert.rejects(runClaudeReview({ ...options, env: {} }), /CLAUDE_CODE_OAUTH_TOKEN/);
});
test('MCP rejects arbitrary tools and invalid verdict; successful report can only be submitted once', () => {
  let saved; const handle = reviewMcpHandler({}, value => { saved = value; });
  const call = (name, args) => handle({ id: 1, method: 'tools/call', params: { name, arguments: args } }).result;
  assert.equal(call('Bash', { command: 'npm test' }).isError, true);
  assert.equal(call('submit_review', { ...report, blockers: ['bug'] }).isError, true);
  assert.equal(saved, undefined);
  assert.equal(call('submit_review', report).isError, undefined);
  assert.deepEqual(saved, report);
  assert.equal(call('submit_review', report).isError, true);
});

test('DeepSeek has isolated credentials and uses the same validated stdio submission', async () => {
  const reserve = { ...options, model: RESERVE_MODEL };
  const result = await runClaudeReview({ ...reserve, spawnImpl: fakeClient({ model: RESERVE_MODEL, reserve: true }) });
  assert.deepEqual(result.report, report);
  for (const model of [REVIEW_MODEL, null]) await assert.rejects(runClaudeReview({ ...reserve,
    spawnImpl: fakeClient({ model, submit: false, reserve: true }) }), /requested review model/);
  await assert.rejects(runClaudeReview({ ...reserve, env: { CLAUDE_CODE_OAUTH_TOKEN: 'fixture-oauth' } }), /DEEPSEEK_API_KEY/);
});

test('only a numeric API error on an unsubmitted failed terminal event survives', async () => {
  const probe = extra => runClaudeReview({ ...options, spawnImpl: fakeClient({
    submit: false, subtype: 'error_during_execution', status: 429, ...extra }) });
  await assert.rejects(probe({}), error => error instanceof ProviderFailure && error.status === 429);
  const tool = JSON.stringify({ type: 'assistant', message: { content: [{ type: 'tool_use', name: 'mcp__review__submit_review' }] } });
  for (const extra of [{ status: '429' }, { status: undefined }, { subtype: 'success' }, { status: 429.5 },
    { model: 'other' }, { submit: true }, { prefix: 'broken\n' }, { prefix: tool + '\n' }])
    await assert.rejects(probe(extra), error => !(error instanceof ProviderFailure) && !error.message.includes('deep-secret'));
});

test('the manual provider check has no candidate, OAuth, extra permissions or review artifact', () => {
  const workflow = readFileSync(new URL('../../.github/workflows/process-next-review.yml', import.meta.url), 'utf8');
  assert.equal(workflow, readFileSync(new URL('../templates/review.yml', import.meta.url), 'utf8'));
  const config = parse(workflow);
  assert.deepEqual(config.permissions, { actions: 'read', contents: 'read', issues: 'read' });
  assert.match(config.jobs.review.if, /github.ref == 'refs\/heads\/dev'/);
  const steps = config.jobs.review.steps;
  const probe = steps.find(step => step.run?.includes('/review-probe.mjs'));
  assert.deepEqual(Object.keys(probe.env), ['DEEPSEEK_API_KEY']);
  assert.match(probe.if, /kind == 'provider-check'/);
  for (const step of steps.filter(step => step.with?.path === 'candidate' || step.id === 'artifact' || step.id === 'review'))
    assert.match(step.if, /kind != 'provider-check'/);
  assert.match(steps.find(step => step.id === 'review').env.DEEPSEEK_API_KEY, /github.ref == 'refs\/heads\/dev'/);
});

test('provider check reviews only fixed synthetic code and requires a validated acceptance', async () => {
  const result = await checkReserve(async ({ model, context, prepared }) => {
    assert.equal(model, RESERVE_MODEL);
    assert.deepEqual(readdirSync(context.repoRoot), []);
    assert.deepEqual(Object.keys(context), ['repoRoot']);
    assert.equal(prepared.packet.implementation, 'const add = (a, b) => a + b;');
    return { report, turns: 2 };
  });
  assert.deepEqual(result, { probe: 'synthetic', model: RESERVE_MODEL, verdict: 'accept', turns: 2 });
  await assert.rejects(checkReserve(async () => ({ report: { ...report, verdict: 'incomplete' } })), /не принят/);
});
