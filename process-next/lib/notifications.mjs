import { createHash } from 'node:crypto';
import { telegramPayload } from '../../scripts/telegram-release.mjs';
import { narrativeLanguages } from '../../scripts/release-narrative.mjs';

const hash = text => createHash('sha256').update(text).digest('hex');
const stablePublished = candidate => ['stable', 'hotfix'].includes(candidate?.kind) && candidate.status === 'published'
  && /^v\d+\.\d+\.\d+$/.test(candidate.tag ?? '');
const russianNotes = (notes, tag) => narrativeLanguages(notes.replace(/\r\n/g, '\n'), { tag }).ru;
export const russianReleaseNotesSha256 = (notes, tag) => hash(russianNotes(notes, tag));

/** An explicit approval can replace the source of a not-yet-sent announcement,
 * not the publication record or the contents of an already sent message. */
export async function completeStableAnnouncement({ candidate, github, git, approvedTelegramRuSha256, ...options }) {
  const receipt = candidate?.announcement;
  const previousApproval = receipt?.publicNotesSha256;
  if (approvedTelegramRuSha256 !== undefined && !/^[a-f0-9]{64}$/.test(approvedTelegramRuSha256))
    throw Error('Approved Russian announcement SHA-256 must be 64 lowercase hex characters');
  if (previousApproval && approvedTelegramRuSha256 && approvedTelegramRuSha256 !== previousApproval)
    throw Error('Saved announcement belongs to a different approval');
  const approval = approvedTelegramRuSha256 ?? previousApproval;
  if (!approval) return announceStableRelease({ ...options, candidate,
    userChangelog: candidate?.releaseData?.userChangelog?.ru });
  if (!stablePublished(candidate)) throw Error('Approved Telegram content requires a published stable or hotfix');
  if (receipt?.status === 'sent') {
    if (receipt.tag !== candidate.tag || !previousApproval) throw Error('This release was already announced');
    return { ...receipt, reused: true };
  }
  const release = await github.getRelease(candidate.tag);
  if (release?.draft !== false || release.prerelease !== false || release.tag_name !== candidate.tag
      || release.target_commitish !== candidate.sha || typeof release.body !== 'string')
    throw Error('Public announcement notes must belong to this exact published release');
  const notes = release.body.replace(/\r\n/g, '\n');
  if (russianReleaseNotesSha256(notes, candidate.tag) !== approval)
    throw Error('Published Russian release notes do not match the approved SHA-256');
  const ref = `refs/tags/${candidate.tag}`;
  const refs = (await git.git(['ls-remote', '--tags', git.remote, ref, `${ref}^{}`])).trim().split('\n')
    .map(row => row.split(/\s+/));
  const target = refs.find(([, name]) => name === `${ref}^{}`) ?? refs.find(([, name]) => name === ref);
  if (target?.[0] !== candidate.sha) throw Error('Published tag no longer identifies this release commit');
  return announceStableRelease({ ...options, candidate, publicNotes: { notes, sha256: approval } });
}

/** Release transport only. The caller stores this small receipt in existing release state.
 * A disconnected POST may already have sent a message: never blindly resend it.
 */
export async function announceStableRelease({ candidate, userChangelog, publicNotes, chat, token,
  receipt = candidate?.announcement, persist, fetchImpl = globalThis.fetch,
  timeoutMs = 15_000, retryAmbiguous = false, now = () => new Date().toISOString() }) {
  if (candidate?.kind === 'beta') return { status: 'not-required', reason: 'Prereleases are silent in Telegram' };
  if (!stablePublished(candidate)) throw Error('Announce a published stable release only');
  if (typeof persist !== 'function') throw Error('Persist the announcement receipt in release state');
  const ru = publicNotes && russianNotes(publicNotes.notes, candidate.tag);
  if (publicNotes && hash(ru) !== publicNotes.sha256) throw Error('Announcement notes do not match their SHA-256');
  const contentDigest = hash(`${candidate.tag}\0${publicNotes ? ru : userChangelog ?? ''}`);
  if (receipt && receipt.publicNotesSha256 !== publicNotes?.sha256)
    throw Error('Saved announcement belongs to a different source');
  if (receipt?.status === 'sent' && !chat) {
    // A local finisher may not possess the hosted Telegram secrets. Delivery
    // was already confirmed; only matching immutable release text is reused.
    if (receipt.tag !== candidate.tag || receipt.contentDigest && receipt.contentDigest !== contentDigest)
      throw Error('Saved announcement belongs to different release text');
    return { ...receipt, reused: true };
  }
  const payload = telegramPayload({ ...(publicNotes ? { notes: publicNotes.notes } : { userChangelog }),
    tag: candidate.tag, chat });
  const digest = hash(JSON.stringify(payload));
  if (receipt && (receipt.tag !== candidate.tag || receipt.digest !== digest)) throw Error('Saved announcement belongs to different text or destination');
  if (receipt?.status === 'sent') return { ...receipt, reused: true };
  if (['sending', 'uncertain'].includes(receipt?.status) && !retryAmbiguous)
    return { ...receipt, status: 'uncertain', reason: 'Telegram may already have accepted the message; inspect before explicitly retrying' };
  if (typeof token !== 'string' || !/^\d+:[A-Za-z0-9_-]+$/.test(token)) throw Error('Explicit Telegram bot token required');
  if (!Number.isInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 60_000) throw Error('Telegram timeout must be within 1–60000 ms');
  const attempt = { tag: candidate.tag, digest, contentDigest, attempt: (receipt?.attempt ?? 0) + 1, status: 'sending', startedAt: now(),
    ...(publicNotes ? { publicNotesSha256: publicNotes.sha256 } : {}) };
  await persist(attempt);
  let response, result;
  try {
    response = await fetchImpl(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload), signal: AbortSignal.timeout(timeoutMs),
    });
    result = await response.json();
  } catch {
    // Do not echo a fetch error: its URL can contain the bot token.
    const uncertain = { ...attempt, status: 'uncertain', reason: 'Telegram response was not received', finishedAt: now() };
    await persist(uncertain); return uncertain;
  }
  if (!response.ok || result?.ok !== true) {
    // A structured Telegram rejection confirms that this attempt did not deliver.
    const failed = { ...attempt, status: result?.ok === false ? 'failed' : 'uncertain',
      reason: `Telegram refused or did not confirm delivery (HTTP ${Number(response.status) || 0})`, finishedAt: now() };
    await persist(failed); return failed;
  }
  if (!Number.isSafeInteger(result.result?.message_id)) {
    const uncertain = { ...attempt, status: 'uncertain', reason: 'Telegram success omitted its message identity', finishedAt: now() };
    await persist(uncertain); return uncertain;
  }
  const sent = { ...attempt, status: 'sent', messageId: result.result.message_id, finishedAt: now() };
  // If this write fails, the durable 'sending' receipt prevents a duplicate POST.
  await persist(sent); return sent;
}
