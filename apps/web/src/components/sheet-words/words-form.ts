/** The admin's form for the firm's words, to and from what the API stores (M17.6). Pure. */
import {
  asLabel,
  SHEET_COLUMNS,
  SHEET_NAMES,
  SHEET_PARTS,
  type SheetName,
  type SheetSettings,
  SheetSettingsSchema,
} from "@groundwork/core";

/** Parts and columns that only this firm has. */
export const KINDS = ["parts", "signoffs", "columns"] as const;
type Kind = (typeof KINDS)[number];
export type OwnPart = {
  /** What stored sheets call it. Empty for a new one. It never shows. */
  name: string;
  kind: Kind;
  words: string;
};
export type Mark = { symbol: string; meaning: string; isException: boolean };
export type WordsForm = {
  /** One word on each line. */
  words: Record<SheetName, string>;
  required: SheetName[];
  own: OwnPart[];
  /** Empty: the reader asks for each sheet. */
  difference: NonNullable<SheetSettings["words"]["difference_is"]> | "";
  dates: NonNullable<SheetSettings["words"]["dates"]> | "";
  /** Whether the firm has standard marks, or every sheet explains its own. */
  hasMarks: boolean;
  marks: Mark[];
};
export type WordsProblem = {
  /** `words.client`, `own.2`, `marks.0` or `marks`. */
  field: string;
  why:
    | ("needed" | "neededAmount" | "requiredWord" | "sameWord")
    | ("sameMark" | "badMark" | "noMarks" | "other");
  word?: string;
};

const text = (words: readonly string[] = []) => words.join("\n");
const linesOf = (words: string) =>
  words
    .split("\n")
    .map((word) => word.trim())
    .filter(Boolean);

export function formOf({ words, required, marks }: SheetSettings): WordsForm {
  const named: Partial<Record<SheetName, string[]>> = { ...words.parts, ...words.columns };
  return {
    words: Object.fromEntries(
      SHEET_NAMES.map((name) => [name, text(named[name])]),
    ) as WordsForm["words"],
    required: [...required],
    own: KINDS.flatMap((kind) =>
      Object.entries(words.others[kind]).map(([name, own]) => ({ name, kind, words: text(own) })),
    ),
    difference: words.difference_is ?? "",
    dates: words.dates ?? "",
    hasMarks: marks !== null,
    marks: (marks?.known ?? []).map((mark) => ({
      ...mark,
      isException: marks?.exceptions.includes(mark.symbol) ?? false,
    })),
  };
}

export function settingsIn(
  form: WordsForm,
): { settings: SheetSettings } | { problems: WordsProblem[] } {
  const problems = [...wordProblems(form), ...markProblems(form)];
  if (problems.length > 0) return { problems };
  const group = (names: readonly SheetName[]) =>
    Object.fromEntries(
      names.flatMap((name) => {
        const words = linesOf(form.words[name]);
        return words.length > 0 ? [[name, words]] : [];
      }),
    );
  const marks = form.marks.filter((mark) => !isEmpty(mark));
  const settings = SheetSettingsSchema.safeParse({
    words: {
      ...{ parts: group(SHEET_PARTS), columns: group(SHEET_COLUMNS), others: ownIn(form) },
      ...(form.difference && { difference_is: form.difference }),
      ...(form.dates && { dates: form.dates }),
    },
    required: form.required,
    marks: form.hasMarks
      ? {
          known: marks.map(({ symbol, meaning }) => ({
            ...{ symbol: symbol.trim(), meaning: meaning.trim() },
          })),
          exceptions: marks.flatMap((mark) => (mark.isException ? [mark.symbol.trim()] : [])),
        }
      : null,
  });
  // Such as a word that is far too long.
  if (!settings.success) return { problems: [{ field: "", why: "other" }] };
  return { settings: settings.data };
}

const isEmpty = ({ symbol, meaning }: Mark) => symbol.trim() === "" && meaning.trim() === "";

function wordProblems({ words, required, own }: WordsForm): WordsProblem[] {
  const has = (name: SheetName) => linesOf(words[name]).length > 0;
  const needed = (["totals", "description"] as const)
    .filter((name) => !has(name))
    .map((name): WordsProblem => ({ field: `words.${name}`, why: "needed" }));
  if (!has("per_client") && !has("per_audit")) {
    needed.push({ field: "words.per_client", why: "neededAmount" });
  }
  const missing = required
    .filter((name) => !has(name) && !needed.some(({ field }) => field === `words.${name}`))
    .map((name): WordsProblem => ({ field: `words.${name}`, why: "requiredWord" }));

  const ownFields = own.map((part, i) => ({ ...part, field: `own.${i}` }));
  const fields = (names: readonly SheetName[], isColumn: boolean) => [
    ...names.map((name) => ({ field: `words.${name}`, words: words[name] })),
    ...ownFields.filter(({ kind }) => (kind === "columns") === isColumn),
  ];
  const twice = [fields(SHEET_PARTS, false), fields(SHEET_COLUMNS, true)].flatMap((group) => {
    const seen = new Set<string>();
    return group.flatMap(({ field, words }) => {
      const again = linesOf(words).find((word) => {
        const label = asLabel(word);
        const isAgain = seen.has(label);
        seen.add(label);
        return isAgain;
      });
      return again ? [{ field, why: "sameWord" as const, word: again }] : [];
    });
  });
  return [...needed, ...missing, ...twice];
}

function markProblems({ hasMarks, marks }: WordsForm): WordsProblem[] {
  if (!hasMarks) return [];
  if (marks.every(isEmpty)) return [{ field: "marks", why: "noMarks" }];
  const seen = new Set<string>();
  return marks.flatMap((mark, i): WordsProblem[] => {
    if (isEmpty(mark)) return [];
    const symbol = mark.symbol.trim();
    const field = `marks.${i}`;
    if (!/^[^\s,;/]{1,20}$/.test(symbol)) return [{ field, why: "badMark" }];
    if (seen.has(symbol)) return [{ field, why: "sameMark" }];
    seen.add(symbol);
    return [];
  });
}

/** Questions are about these too, so they can't be names of a part. */
const TAKEN = [...SHEET_NAMES, "sheet", "table", "lines", "dates", "difference_is"];

/** The firm's own parts. A new one gets a name from its word, one that no other has. */
function ownIn({ own }: WordsForm) {
  const filled = own.filter(({ words }) => linesOf(words).length > 0);
  const taken = new Set<string>([...TAKEN, ...filled.map(({ name }) => name)]);
  const others: Record<Kind, Record<string, string[]>> = { parts: {}, signoffs: {}, columns: {} };
  for (const { name, kind, words } of filled) {
    const lines = linesOf(words);
    others[kind][name || newName(lines[0] ?? "", taken)] = lines;
  }
  return others;
}

function newName(word: string, taken: Set<string>): string {
  const base = word
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^[^a-z]+|_+$/g, "");
  let name = base || "own";
  for (let i = 2; taken.has(name); i++) name = `${base || "own"}_${i}`;
  taken.add(name);
  return name;
}

export const SECTIONS = ["columns", "parts", "own", "difference", "dates", "marks"] as const;
export type Section = (typeof SECTIONS)[number];

/** Where two versions differ, in the words of the page's headings. */
export function changedSections(before: WordsForm, now: WordsForm): Section[] {
  const partOf = (form: WordsForm, section: Section): unknown => {
    const named = (names: readonly SheetName[]) =>
      names.map((name) => [form.words[name], form.required.includes(name)]);
    if (section === "columns") return named(SHEET_COLUMNS);
    if (section === "parts") return named(SHEET_PARTS);
    if (section === "marks") return [form.hasMarks, form.marks];
    return form[section];
  };
  const isSame = (section: Section) =>
    JSON.stringify(partOf(before, section)) === JSON.stringify(partOf(now, section));
  return SECTIONS.filter((section) => !isSame(section));
}
