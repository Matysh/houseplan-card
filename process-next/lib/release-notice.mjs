/** In-app notice is another delivery of the owner-approved stable notes. */
export const releaseNoticePath = 'custom_components/houseplan/release_notice.json';

const actions = new Set([
  'settings-3d', 'furniture-catalog', 'editor:plan', 'editor:devices', 'editor:decor', 'editor:paint',
]);

export function validateReleaseNoticeOptions(approval, notes) {
  if (approval.showWhatsNew !== undefined && typeof approval.showWhatsNew !== 'boolean')
    throw Error('showWhatsNew must be a boolean when explicitly provided');
  const shortcuts = approval.whatsNewActions;
  if (shortcuts === undefined) return;
  if (!Array.isArray(shortcuts)) throw Error('whatsNewActions must be an array');
  const counts = ['ru', 'en'].map(lang => {
    const paragraphs = notes[lang].split(/\n[^\S\n]*\n/).slice(1).map(block => block.trim()).filter(Boolean);
    const footer = /^\[[^\]\n]+\]\((https:\/\/[^\s)]+)\)$/.exec(paragraphs.at(-1) ?? '');
    if (footer && /^https:\/\/github\.com\/Matysh\/houseplan-card\/(?:issues\?q=|milestone\/\d+)/i.test(footer[1]))
      paragraphs.pop();
    return paragraphs.length;
  });
  if (shortcuts.length && counts[0] !== counts[1])
    throw Error('What’s new actions require matching paragraph counts in both languages');
  const seen = new Set();
  for (const row of shortcuts) {
    if (!row || !Number.isSafeInteger(row.paragraph) || row.paragraph < 1
        || counts.some(count => row.paragraph > count) || seen.has(row.paragraph) || !actions.has(row.action))
      throw Error('Each What’s new action must name a unique paragraph in both languages and a supported destination');
    seen.add(row.paragraph);
  }
}

export function releaseNoticeFile(tag, notes) {
  if (!notes) return '{}\n';
  validateReleaseNoticeOptions(notes.approval, notes);
  return JSON.stringify({
    version: tag.slice(1), showWhatsNew: notes.approval.showWhatsNew === true,
    ru: notes.ru, en: notes.en,
    actions: (notes.approval.whatsNewActions ?? []).map(({ paragraph, action }) => ({ paragraph, action })),
  }, null, 2) + '\n';
}
