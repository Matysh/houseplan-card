/** Candidates arrive in paint order, topmost first. Only the hits at the
 * current pointer participate. A strictly contained hit outranks its cover. */
export function orderEditorHits<T>(
  hits: readonly T[], contains: (outer: T, inner: T) => boolean,
): T[] {
  const covers = hits.map((outer, index) => hits.map((inner, other) =>
    other !== index && contains(outer, inner)));
  const remaining = hits.map((_, index) => index);
  const ordered: T[] = [];
  while (remaining.length) {
    const next = remaining.findIndex(outer => !remaining.some(inner => covers[outer][inner] && !covers[inner][outer]));
    const [index] = remaining.splice(Math.max(0, next), 1);
    ordered.push(hits[index]);
  }
  return ordered;
}
