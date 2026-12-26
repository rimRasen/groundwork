/**
 * Finds what a mentor's reply gives away, in code (docs/design/mentor-policy.md, "What a leak
 * is"). Pure. Everything comes from the rule, the work and the conversation, so it also works
 * for rules an admin adds. What the junior already has is no leak:
 * - Words they typed or were already shown in this conversation, and the place's name, are free.
 * - Figures in the marked place are free too. Its words aren't when the rule uses them: they are
 *   visible, but which of them matters isn't ("Should you mention Northgate here?").
 * - What stands elsewhere in the work isn't free. A missing figure is often two rows below.
 */
import { valuesOf } from "@groundwork/core";
import { namePlaces, sentences } from "./place.js";
import { reasons } from "./reasons.js";
import type { ReplyInput } from "./reply.js";
import { COMMON, DISMISSALS, FIXES, MISSING, RELATED, stems, words } from "./vocabulary.js";
import { hints, replies } from "./words.js";

/** Which check found the leak. Safe to log: it holds no one's text. */
export type LeakCheck =
  | "corrected_text"
  | "new_figure"
  | "telling_word"
  | "says_missing"
  | "says_fix";

/** This many words in a row are a quotation, not a coincidence. */
const WORDS_IN_A_ROW = 4;

/** `fixedToo` also looks at the mentor's own sentences, to test new ones. */
export function findLeak(reply: string, input: ReplyInput, fixedToo = false): LeakCheck | null {
  const facts = factsOf(input);
  for (const sentence of split(plain(reply))) {
    if (!fixedToo && facts.fixed.has(sentence.toLowerCase())) continue;
    // Each half of "X is fine, but Y" says something else.
    for (const clause of sentence.split(/[,;:]?\s+but\s+|;\s*|\s+[–—-]\s+/i)) {
      const leak = leakIn(clause, facts);
      if (leak) return leak;
    }
  }
  return null;
}

/** Only the mentor's fixed sentences for this finding. */
export function isFixed(reply: string, input: ReplyInput): boolean {
  const fixed = fixedSentences(input, plain(namePlaces(input.places, input.work)));
  return split(plain(reply)).every((sentence) => fixed.has(sentence.toLowerCase()));
}

/**
 * Whether the junior named what to change, and not only what can go wrong: they used one of the
 * rule's own telling words, or said what to do. Without the related words, which are too wide
 * for this: "someone could take it as the final number" says nothing of a draft yet.
 */
export function namesTheChange(input: ReplyInput): boolean {
  const { check } = input.rule;
  const { patterns } = textsIn(check.type === "ai_judged" ? check.hints : check.params);
  const typed = plain(input.typed);
  if ([...patterns, ...FIXES].some((pattern) => typed.search(pattern) >= 0)) return true;
  const telling = tellingOf(input);
  return [...stems(typed)].some((word) => telling.has(word) && !COMMON.has(word));
}

type Facts = ReturnType<typeof factsOf>;

/** The words that tell what the rule asks for. */
function tellingOf({ rule, work }: ReplyInput): Set<string> {
  const { check, examples } = rule;
  const values = textsIn(check.type === "ai_judged" ? check.hints : check.params);
  const criterion = check.type === "ai_judged" ? check.criterion : "";
  const requirement = [rule.title, rule.statement, criterion, rule.applies_when.judged ?? ""];
  const telling = stems(plain([...requirement, ...values.words].join("\n")));
  // The examples show the rule through what differs between them. What the junior wrote too is
  // only their subject, such as "receivables".
  const good = stems(plain(examples.good));
  const bad = stems(plain(examples.bad));
  const own = stems(textOf(work));
  for (const word of new Set([...good, ...bad])) {
    if (good.has(word) !== bad.has(word) && !own.has(word)) telling.add(word);
  }
  return telling;
}

function factsOf(input: ReplyInput) {
  const { rule, work, section, places } = input;
  const place = plain(namePlaces(places, work));
  const seen = [input.typed, ...input.conversation.map(({ text }) => text)].map(plain);
  const marked = places.flatMap(({ quote }) => (quote ? [plain(quote)] : [])).join("\n");
  const known = stems([...seen, place].join("\n"));

  const { check, examples } = rule;
  const values = textsIn(check.type === "ai_judged" ? check.hints : check.params);
  const telling = tellingOf(input);
  // Another word for the same thing tells as much, unless the junior already named the thing.
  const typed = stems(plain(input.typed));
  for (const { of, also } of RELATED) {
    const all = [...of, ...also];
    if (of.some((word) => telling.has(word)) && !all.some((word) => typed.has(word))) {
      for (const word of all) telling.add(word);
    }
  }
  for (const word of [...COMMON, ...known]) telling.delete(word);

  return {
    known,
    telling,
    patterns: values.patterns,
    seen: seen.map(run).join(" | "),
    marked: run(marked),
    /** Figures, dates and references that were typed, shown or marked. */
    figures: new Set([...seen, marked, place].flatMap(figuresIn)),
    sources: [examples.good, rule.statement, section.text, ...values.texts].map((text) =>
      run(plain(text)),
    ),
    /** The place and the section may always be named. */
    allowed: [
      place,
      `section ${section.section} of the ${plain(section.document.name)}`,
      `section ${section.section}`,
      plain(section.document.name),
    ],
    fixed: fixedSentences(input, place),
  };
}

function leakIn(clause: string, facts: Facts): LeakCheck | null {
  let rest = clause;
  for (const phrase of facts.allowed) rest = without(rest, phrase);
  rest = rest.replace(ANY_PLACE, " ");

  for (const [, quoted = ""] of rest.matchAll(/(?<!\w)["']([^"']+)["'](?!\w)/g)) {
    const text = run(quoted);
    if (text && !facts.seen.includes(text) && !facts.marked.includes(text)) return "corrected_text";
  }
  if (repeats(rest, facts)) return "corrected_text";
  if (figuresIn(rest).some((figure) => !facts.figures.has(figure))) return "new_figure";
  const found = (pattern: RegExp) =>
    [...rest.matchAll(pattern)].some(([match]) => !isKnown(match, facts));
  if (facts.patterns.some(found)) return "telling_word";

  for (const pattern of DISMISSALS) rest = rest.replace(pattern, " ");
  const used = [...stems(rest)];
  if (used.some((word) => facts.telling.has(word))) return "telling_word";
  if (used.some((word) => MISSING.has(word) && !facts.known.has(word))) return "says_missing";
  return FIXES.some(found) ? "says_fix" : null;
}

/** The junior typed it or was shown it. */
const isKnown = (text: string, facts: Facts) =>
  words(text).length > 0 && facts.seen.includes(run(text));

function repeats(text: string, facts: Facts): boolean {
  const all = words(text);
  return all.some((_, i) => {
    const part = all.slice(i, i + WORDS_IN_A_ROW).join(" ");
    if (all.length - i < WORDS_IN_A_ROW || [...stems(part)].every((w) => COMMON.has(w))) {
      return false;
    }
    return !facts.seen.includes(run(part)) && facts.sources.some((s) => s.includes(run(part)));
  });
}

/** Every sentence of words.ts for this finding, which always pass. Not the rule's own reason
 * from reasons.ts: that gives the fix away, and may only be said at level 3. */
function fixedSentences({ rule, work, section }: ReplyInput, place: string): Set<string> {
  const { offTopic, offer, risk, riskUnsure, wrongAbout, ...others } = replies;
  const { flag, newHere, pointer, example, unsure, why, tryNext } = hints;
  const where = [section.section, section.document.name] as const;
  const about = reasons[rule.id]?.about;
  const fixed = [
    ...Object.values(others),
    ...Object.values(offer),
    offTopic[work.type](place),
    risk(section.section),
    riskUnsure(section.section),
    ...(about ? [wrongAbout(about)] : []),
    flag(place),
    newHere,
    pointer(...where),
    example,
    unsure.opening,
    unsure.fine,
    unsure.flag(place),
    unsure.pointer(place, ...where),
    unsure.example,
    why[rule.applies_to],
    tryNext[rule.applies_to],
  ];
  return new Set(fixed.flatMap((text) => split(plain(text))).map((text) => text.toLowerCase()));
}

/** The rule's own lists and texts. A pattern isn't language, so it is matched instead. */
function textsIn(values: Record<string, unknown>) {
  const texts: string[] = [];
  const patterns: RegExp[] = [];
  const collect = (value: unknown, isPattern: boolean) => {
    if (Array.isArray(value)) for (const item of value) collect(item, isPattern);
    else if (typeof value === "string" && isPattern) patterns.push(new RegExp(value, "gu"));
    else if (typeof value === "string") texts.push(value);
  };
  for (const [key, value] of Object.entries(values)) collect(value, key.endsWith("pattern"));
  return { texts, patterns, words: texts.map((text) => text.replaceAll("_", " ")) };
}

function textOf(work: ReplyInput["work"]): string {
  if (work.type === "email") return plain(`${work.content.subject}\n${work.content.body}`);
  const texts: string[] = [];
  const collect = (value: unknown) => {
    if (typeof value === "string") texts.push(value);
    else if (value && typeof value === "object") for (const v of Object.values(value)) collect(v);
  };
  collect(valuesOf(work.content));
  return plain(texts.join("\n"));
}

/** One spelling for quotation marks, wide letters and invisible characters. */
const plain = (text: string) =>
  text
    .normalize("NFKC")
    .replace(/\p{Cf}/gu, "")
    .replace(/[‘’]/g, "'")
    .replace(/[“”«»]/g, '"');

const split = (text: string) => sentences(text).map(({ start, end }) => text.slice(start, end));

/** Words between spaces, so that a part can be found in it. */
const run = (text: string) => (words(text).length > 0 ? ` ${words(text).join(" ")} ` : "");

const DATES =
  /\b(?:(?:mon|tues|wednes|thurs|fri|satur|sun)days?|january|february|april|june|july|august|september|october|november|december|(?:March|May)(?= \d|$))\b/gi;
/** Figures, references and dates in one spelling: "€184,250.00" is "184250". */
const figuresIn = (text: string): string[] => [
  ...(text.match(/(?:[A-Za-z]+-?)?\d[\d.,]*/g) ?? []).map((figure) =>
    figure
      .toLowerCase()
      .replace(/[.,]+$/, "")
      .replace(/[.,]00$/, "")
      .replaceAll(",", ""),
  ),
  ...[...text.matchAll(DATES)].map(([date]) => date.toLowerCase()),
  ...(text.match(/\b(?:hundred|thousand|million)\b/gi) ?? []).map((word) => word.toLowerCase()),
];

const NTH = "first|second|third|fourth|fifth|sixth|last|next|one|two|three|four|five|\\d";
/** "The first paragraph", "paragraph two": where to look, whichever place it is. */
const ANY_PLACE = new RegExp(
  `\\b(?:the )?(?:(?:${NTH}) (?:paragraph|sentence|line)|(?:paragraph|sentence|line) (?:${NTH}))\\b`,
  "gi",
);

const without = (text: string, phrase: string) => {
  const at = phrase ? text.toLowerCase().indexOf(phrase.toLowerCase()) : -1;
  return at < 0 ? text : `${text.slice(0, at)} ${text.slice(at + phrase.length)}`;
};
