/**
 * @groundwork/core: code shared by the API, the web app and (later) the browser
 * extension and spreadsheet add-in. Pure TypeScript with no I/O and no Node-only
 * imports, so it runs anywhere.
 */

/** Collapses runs of whitespace to one space and trims, so text can be compared
 * regardless of line breaks (used by the exact-text rules such as the disclaimers). */
export function normalizeWhitespace(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

export * from "./playbook/index.js";
export * from "./work/email.js";
