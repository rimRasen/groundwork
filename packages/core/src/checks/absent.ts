/**
 * Parts that a sheet doesn't have at all (M17.5, D-039). One that the firm always wants is a
 * finding of the rule about it. Without any other, the rules about it have nothing to say. In our
 * template every part is there, blank or not.
 */
import type { CheckFunction, Location, Rule } from "../playbook/index.js";
import { placesOf } from "../work/places.js";
import type { SheetName } from "../work/sheet/settings.js";
import type { Work } from "./types.js";

type Parts = { about: SheetName[]; needs: SheetName[] };
const named = (value: unknown) => (Array.isArray(value) ? value : []) as SheetName[];

/** What each check looks for, and what it only compares that with. */
const PARTS_OF_CHECK: Partial<
  Record<CheckFunction, (params: Record<string, unknown>) => Partial<Parts>>
> = {
  header_complete: ({ fields }) => ({ about: named(fields) }),
  lines_have_source: () => ({ about: ["source"] }),
  cross_references_exist: () => ({ needs: ["source"] }),
  preparer_signed: () => ({ about: ["preparer"] }),
  reviewer_signoff_valid: () => ({ about: ["reviewer"] }),
  totals_foot: ({ amounts }) => ({ about: named(amounts) }),
  lines_cross_foot: () => ({ about: ["difference"], needs: ["per_client", "per_audit"] }),
  agrees_to_trial_balance: ({ total = "per_audit" }) => ({
    ...{ about: ["trial_balance"], needs: [total as SheetName] },
  }),
  conclusion_present: () => ({ about: ["conclusion"] }),
};
/** A rule that the model judges is about the part it points at. */
const PART_AT: Partial<Record<Location, SheetName>> = {
  "wp.header.objective": "objective",
  "wp.signoff.preparer": "preparer",
  "wp.signoff.reviewer": "reviewer",
  "wp.lines.tick": "tick",
  "wp.legend": "legend",
  "wp.conclusion": "conclusion",
};

/** The parts that a rule is about, and those it needs besides. */
export function partsOfRule({ check, location }: Rule, work: Work): Parts {
  if (check.type === "ai_judged") {
    const part = PART_AT[location];
    return { about: part ? [part] : [], needs: [] };
  }
  if (check.function === "tick_marks_in_legend") {
    // With marks of the firm's own, the sheet needs no legend.
    const hasOwnMarks = work.type === "workpaper" && Boolean(work.context.firm?.marks);
    return { about: hasOwnMarks ? [] : ["legend"], needs: ["tick"] };
  }
  const { about = [], needs = [] } = PARTS_OF_CHECK[check.function]?.(check.params) ?? {};
  return { about, needs };
}

/** Without a list of the firm's own, every part of our template has to be there. */
const isRequiredIn = (work: Work, name: SheetName) =>
  work.type === "workpaper" && (work.context.firm?.required.includes(name) ?? true);

export function absentParts(rule: Rule, work: Work) {
  const nothing = { isAboutNothing: false, isRequired: false };
  if (work.type !== "workpaper" || !work.content.layout) return nothing;
  const { has } = placesOf(work.content);
  const { about, needs } = partsOfRule(rule, work);
  if (needs.some((name) => !has(name))) return { ...nothing, isAboutNothing: true };
  const absent = about.filter((name) => !has(name));
  return {
    isAboutNothing: absent.length > 0 && absent.length === about.length,
    isRequired: absent.some((name) => isRequiredIn(work, name)),
  };
}

/** Rules that this sheet has nothing for. Not those that will have a finding about it. */
export const cannotApply = (rule: Rule, work: Work): boolean => {
  const { isAboutNothing, isRequired } = absentParts(rule, work);
  return isAboutNothing && !isRequired;
};
