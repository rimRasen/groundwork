/**
 * A stored workpaper as it leaves the API (M17.5). Today's pages draw our template from `content`.
 * A sheet that would look wrong there is in `sheet` instead, and `content` is null, so that no
 * page can draw it as ours before it knows how (M17.6).
 */
import {
  cannotApply,
  looksLikeOurs,
  placesOf,
  SHEET_NAMES,
  type SheetLayout,
  type SheetName,
  type WorkpaperContent,
  type WorkpaperWork,
} from "@groundwork/core";
import type { Person } from "../auth/auth.js";
import type { Transaction } from "../db/request.js";
import { latestVersions } from "../playbook/playbook.js";
import { settingsOf } from "../sheets/sheet-words.js";

type Content = Omit<WorkpaperContent, "layout">;
export type OtherSheet = Content & { layout: SheetLayout };
/** What people besides the junior get of it: not what was asked, nor what was left over. */
export type SheetForOthers = Content & { layout: Omit<SheetLayout, "answers" | "unused"> };

const isOther = (content: WorkpaperContent): content is OtherSheet => !looksLikeOurs(content);

function inOurTemplate({ layout: _, ...content }: WorkpaperContent): Content {
  return content;
}

export function shownSheet(content: WorkpaperContent | null): {
  content: Content | null;
  sheet?: OtherSheet;
} {
  if (!content) return { content: null };
  return isOther(content) ? { content: null, sheet: content } : { content: inOurTemplate(content) };
}

export function sheetForOthers(content: WorkpaperContent | null): {
  content: Content | null;
  sheet?: SheetForOthers;
} {
  const { sheet, ...shown } = shownSheet(content);
  if (!sheet) return shown;
  const { answers: _answers, unused: _unused, ...layout } = sheet.layout;
  return { ...shown, sheet: { ...sheet, layout } };
}

/**
 * What the firm has words for and this sheet doesn't have, and the rules that don't apply for that
 * reason (D-039), for the junior. A part that has to be there isn't a reason: the check has a
 * finding about it.
 */
export async function notOnSheet(tx: Transaction, person: Person, content: WorkpaperContent) {
  const { words, required, marks } = await settingsOf(tx, person.organization.id);
  const work: WorkpaperWork = {
    ...{ type: "workpaper", content },
    context: { engagementIndex: [], staffInitials: [], firm: { required, marks } },
  };
  const { has } = placesOf(content);
  const named: Partial<Record<SheetName, string[]>> = { ...words.parts, ...words.columns };
  return {
    missing: SHEET_NAMES.flatMap((name) => {
      const [word] = named[name] ?? [];
      return word && !has(name) ? [{ name, word, required: required.includes(name) }] : [];
    }),
    notApplying: (await latestVersions(tx, person.organization.id))
      .filter(({ enabled, rule }) => enabled && rule.applies_to === "workpaper")
      .filter(({ rule }) => cannotApply(rule, work))
      .map(({ id, rule }) => ({ id, title: rule.title })),
  };
}
