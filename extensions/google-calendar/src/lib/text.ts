/**
 * Presentation helpers with no Raycast dependencies, so they stay unit-testable
 * (`@raycast/api` is injected by the host at runtime and cannot be imported by
 * the test runner).
 */

/**
 * Shortens accessory text so it cannot crowd the other accessories out of a
 * list row. Prefers cutting on a word boundary, and only does so when that
 * keeps most of the budget — otherwise a single long token would collapse the
 * result to almost nothing. Callers should keep the full value in a tooltip.
 */
export function truncate(value: string, maxLength = 30): string {
  const collapsed = value.replace(/\s+/g, " ").trim();
  if (collapsed.length <= maxLength) return collapsed;

  const clipped = collapsed.slice(0, maxLength - 1);
  const lastSpace = clipped.lastIndexOf(" ");
  const stem = lastSpace > (maxLength - 1) * 0.6 ? clipped.slice(0, lastSpace) : clipped;
  return `${stem.replace(/[\s,;:.–—-]+$/, "")}…`;
}
