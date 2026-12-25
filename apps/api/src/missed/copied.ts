/**
 * Keeps an example fictional (M8.4): it may not repeat the work it was inspired by. Three
 * things are refused, and the admin is told which words to change:
 *
 * 1. Six words in a row. Shorter runs are everyday phrases ("thank you for your email"), and
 *    the pattern that was missed has to stay possible. Punctuation, case and line breaks don't
 *    count. A longer polite phrase is refused too: rewording it costs a moment.
 * 2. An amount: any number from 1,000 up, however it is written, except a year. In a workpaper
 *    the figures are the content, and there are hardly six words in a row.
 * 3. A name that is known: the recipient, the client, the engagement, and who signed it.
 *
 * The firm's own words, such as the confidentiality notice, may be repeated: they come from
 * the playbook, and an example can't do without them. This can't recognise a paraphrase or
 * somebody named in the text, so the page asks for new names, amounts and clients as well.
 */
export const COPIED_WORDS = 6;

type Copied = {
  example: string[];
  work: string[];
  /** Names that are known to belong to the work. */
  names: string[];
  /** The firm's own words. */
  playbook: string[];
};

/** What the example repeats, in its own words. Empty when it is fine. */
export function copiedFrom({ example, work, names, playbook }: Copied): string[] {
  const taken = new Set(work.flatMap(runsOf));
  const allowed = new Set(playbook.flatMap(runsOf));
  const figures = new Set(work.flatMap(figuresIn).map(({ value }) => value));
  const known = new Set(playbook.flatMap(figuresIn).map(({ value }) => value));
  const found = example.flatMap((text) => [
    ...stretches(text, (run) => taken.has(run) && !allowed.has(run)),
    ...figuresIn(text)
      .filter(({ value }) => figures.has(value) && !known.has(value))
      .map(({ written }) => written),
    ...names.filter((name) => containsName(text, name)),
  ]);
  return [...new Set(found)];
}

const wordsOf = (text: string) => [...text.matchAll(/[\p{L}\p{N}]+/gu)];
const runAt = (words: RegExpExecArray[], start: number) =>
  words
    .slice(start, start + COPIED_WORDS)
    .map(([word]) => word.toLowerCase())
    .join(" ");

/** Every run of six words. */
function runsOf(text: string): string[] {
  const words = wordsOf(text);
  const count = Math.max(0, words.length - COPIED_WORDS + 1);
  return Array.from({ length: count }, (_, i) => runAt(words, i));
}

/** The longest stretches made of such runs, as they are written. */
function stretches(text: string, isCopied: (run: string) => boolean): string[] {
  const words = wordsOf(text);
  const found: { from: number; to: number }[] = [];
  runsOf(text).forEach((run, i) => {
    if (!isCopied(run)) return;
    const last = found.at(-1);
    const to = i + COPIED_WORDS - 1;
    if (last && i <= last.to + 1) last.to = to;
    else found.push({ from: i, to });
  });
  return found.map(({ from, to }) => {
    const [first, last] = [words[from], words[to]];
    return first && last ? text.slice(first.index, last.index + last[0].length) : "";
  });
}

/** Numbers from 1,000 up. "4,200.50", "4.200,50" and 4200.5 are the same one. */
function figuresIn(text: string): { written: string; value: string }[] {
  return [...text.matchAll(/\d+(?:[.,'’ \u00a0]\d{3}(?!\d))*(?:[.,]\d+)?/g)]
    .map(([written]) => {
      const [, whole = "", rest = ""] = /^(.*?)(?:[.,](\d{1,2}|\d{4,}))?$/.exec(written) ?? [];
      const decimals = rest.replace(/0+$/, "");
      const digits = whole.replace(/\D/g, "");
      return { written, digits, value: decimals ? `${digits}.${decimals}` : digits };
    })
    .filter(({ digits }) => digits.length >= 4 && !/^(19|20)\d\d$/.test(digits));
}

/** The whole name, as words of their own. */
export function containsName(text: string, name: string): boolean {
  const words = (one: string) => ` ${wordsOf(one.toLowerCase()).join(" ")} `;
  return words(name).trim() !== "" && words(text).includes(words(name));
}

/** Every text and number inside a JSON value. */
export function textsIn(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (typeof value === "number") return [String(value)];
  return value && typeof value === "object" ? Object.values(value).flatMap(textsIn) : [];
}
