import dictionary from './es.json' with { type: 'json' };

/** #1989: lazy `settings` × `es` chunk; must match the entry build before it is committed. */
export const fingerprint = '__HOUSEPLAN_SOURCE_FINGERPRINT__';

export { dictionary };
