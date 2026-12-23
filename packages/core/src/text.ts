/** Collapses runs of whitespace to one space and trims, so text can be compared
 * regardless of line breaks (used by the exact-text rules such as the disclaimers). */
export function normalizeWhitespace(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}
