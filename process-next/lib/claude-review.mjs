import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { REVIEW_MODEL, RESERVE_MODEL, REVIEW_TOOLS } from './review.mjs';

// Only a typed error from the terminal CLI event can authorize a different provider.
export class ProviderFailure extends Error {
  constructor(status) {
    super(`Провайдер ревью вернул HTTP ${status}.`);
    this.status = status;
  }
}

// The model has only our read-only Git tools; no shell, edits, hooks or project MCP.
export function claudeInvocation({ directory, model, maxTurns }) {
  return ['--print', '--model', model, '--effort', 'high', '--max-turns', String(maxTurns),
    '--output-format', 'stream-json', '--verbose', '--no-session-persistence',
    '--setting-sources', '', '--settings', join(directory, 'settings.json'),
    '--strict-mcp-config', '--mcp-config', join(directory, 'mcp.json'),
    '--tools', '', '--allowedTools', 'mcp__review__*',
    '--system-prompt-file', join(directory, 'system.txt')];
}

export async function runClaudeReview({ context, prepared, model, maxTurns, onProgress,
  env = process.env, spawnImpl = spawn }) {
  const reserve = model === RESERVE_MODEL;
  if (!(reserve ? env.DEEPSEEK_API_KEY?.trim() : model === REVIEW_MODEL && env.CLAUDE_CODE_OAUTH_TOKEN))
    throw Error('Invalid review model or missing CLAUDE_CODE_OAUTH_TOKEN or DEEPSEEK_API_KEY');
  const directory = mkdtempSync(join(tmpdir(), 'houseplan-review-'));
  const submission = join(directory, 'submission.json');
  // No runner/GitHub credentials, inherited endpoints, user settings or previous sessions.
  const childEnv = { HOME: directory, DISABLE_AUTOUPDATER: '1', CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1' };
  for (const key of ['PATH', 'TMPDIR', 'LANG', 'SystemRoot']) if (env[key]) childEnv[key] = env[key];
  if (reserve) Object.assign(childEnv, {
    ANTHROPIC_BASE_URL: 'https://api.deepseek.com/anthropic', ANTHROPIC_AUTH_TOKEN: env.DEEPSEEK_API_KEY,
    ANTHROPIC_MODEL: model, ANTHROPIC_DEFAULT_OPUS_MODEL: model, ANTHROPIC_DEFAULT_SONNET_MODEL: model,
    ANTHROPIC_DEFAULT_HAIKU_MODEL: model, CLAUDE_CODE_SUBAGENT_MODEL: model,
  });
  else childEnv.CLAUDE_CODE_OAUTH_TOKEN = env.CLAUDE_CODE_OAUTH_TOKEN;
  try {
    writeFileSync(join(directory, 'context.json'), JSON.stringify(context));
    writeFileSync(join(directory, 'system.txt'), prepared.system);
    writeFileSync(join(directory, 'settings.json'), JSON.stringify({ disableAllHooks: true, enabledPlugins: {}, permissions: { defaultMode: 'dontAsk' } }));
    writeFileSync(join(directory, 'mcp.json'), JSON.stringify({ mcpServers: { review: {
      command: process.execPath, args: [fileURLToPath(new URL('./review-mcp.mjs', import.meta.url)), directory],
    } } }));
    const result = await new Promise((resolve, reject) => {
      const child = spawnImpl('claude', claudeInvocation({ directory, model, maxTurns }), {
        cwd: directory, env: childEnv, windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'],
      });
      let pending = '', final = null, invalid = null, attemptedSubmission = false;
      const timer = setTimeout(() => { invalid = Error('Claude Code review timed out; no complete verdict'); child.kill('SIGTERM'); }, 45 * 60_000);
      child.stdout.setEncoding('utf8');
      const consume = line => {
        if (!line.trim()) return;
        let event; try { event = JSON.parse(line); } catch { invalid = Error('Invalid Claude Code result stream'); return; }
        if (!event || typeof event.type !== 'string' || final) { invalid = Error('Invalid Claude Code result stream'); return; }
        if (event.type === 'result') final = event;
        if (event.type === 'assistant') for (const block of event.message?.content ?? []) {
          if (block?.type !== 'tool_use' || !REVIEW_TOOLS.some(tool => block.name === 'mcp__review__' + tool.name)) continue;
          if (block.name === 'mcp__review__submit_review') attemptedSubmission = true;
          onProgress({ phase: 'review', tool: block.name });
        }
      };
      child.stdout.on('data', chunk => {
        pending += chunk;
        let end; while ((end = pending.indexOf('\n')) >= 0) { consume(pending.slice(0, end)); pending = pending.slice(end + 1); }
        if (pending.length > 8 * 1024 * 1024) { invalid = Error('Claude Code output exceeded limit'); child.kill('SIGTERM'); }
      });
      child.on('error', error => { clearTimeout(timer); reject(Error(`Claude Code could not start: ${error.code ?? 'spawn error'}`)); });
      child.on('close', code => {
        clearTimeout(timer); consume(pending);
        if (invalid) return reject(invalid);
        const models = Object.keys(final?.modelUsage ?? {});
        if (models.length && !models.includes(model)) return reject(Error('Claude Code did not use the requested review model'));
        if (code !== 0 || !final || final.is_error || final.subtype !== 'success') {
          const status = final?.api_error_status;
          if (final?.is_error === true && Number.isInteger(status) && status >= 400 && status <= 599
            && !attemptedSubmission && !existsSync(submission))
            return reject(new ProviderFailure(status));
          return reject(Error('Claude Code review incomplete'));
        }
        if (reserve && !models.includes(model)) return reject(Error('Claude Code did not confirm the requested review model'));
        resolve(final);
      });
      child.stdin.end(JSON.stringify(prepared.packet));
    });
    let report;
    try { report = JSON.parse(readFileSync(submission, 'utf8')); }
    catch { throw Error('Review incomplete: Claude Code did not submit a structured review'); }
    return { report, usage: result.usage ?? null, turns: result.num_turns ?? null };
  } finally { rmSync(directory, { recursive: true, force: true }); }
}
