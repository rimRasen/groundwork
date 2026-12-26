/**
 * The hint ladder's words, levels 0 to 3 (docs/design/mentor-policy.md). No model: templates
 * filled from the finding and the rule, and the rule's prepared question, word for word.
 */
import type { Rule } from "@groundwork/core";
import { otherArea, shownExample } from "./example.js";
import { type MentorWork, namePlaces, type Place } from "./place.js";
import { reasons } from "./reasons.js";
import type { Section } from "./section.js";
import { places as placeWords, hints as words } from "./words.js";

export type Level = 0 | 1 | 2 | 3;

/** What one conversation is about: one rule, with all its places in the work. */
export type Topic = {
  rule: Rule;
  places: Place[];
  /** The checker isn't certain (a "question" finding), so nothing is stated. The mentor says
   * so once, when the conversation opens. */
  unsure: boolean;
  work: MentorWork;
  /** The section of the firm's standard that the rule comes from. */
  section: Section;
  /** Which of the rule's prepared questions to show. The first by default. */
  question?: number;
  /** The junior's first conversation about this rule: they may start with the example. */
  isFirst?: boolean;
};

export type Hint = { level: Level; text: string; section?: Section };

/** A rule without a prepared question goes straight from the flag to the pointer. */
export function nextLevel(level: 0 | 1 | 2, rule: Rule): 1 | 2 | 3 {
  if (level === 0) return rule.questions ? 1 : 2;
  return level === 1 ? 2 : 3;
}

/** Undefined only at level 1, when the rule has no prepared question. */
export function hint(level: 0 | 2 | 3, topic: Topic): Hint;
export function hint(level: Level, topic: Topic): Hint | undefined;
export function hint(level: Level, topic: Topic): Hint | undefined {
  const { rule, unsure, section } = topic;
  const where = [section.section, section.document.name] as const;
  switch (level) {
    case 0: {
      const place = namePlaces(topic.places, topic.work);
      return { level, text: unsure ? words.unsure.flag(place) : words.flag(place) };
    }
    case 1: {
      const questions = rule.questions ?? [];
      const question = questions[(topic.question ?? 0) % questions.length];
      return question === undefined ? undefined : { level, text: question };
    }
    case 2: {
      const place = namePlaces(topic.places, topic.work);
      const text = unsure ? words.unsure.pointer(place, ...where) : words.pointer(...where);
      return { level, text, section };
    }
    case 3:
      return { level, text: workedExample(topic) };
  }
}

/**
 * The first message of a conversation, or of its next turn. `said` is what the mentor has said
 * in it so far.
 *
 * With no place to mark, "the text of this email" points at everything, so the mentor starts
 * with the question. Not the first time: then the junior chooses between the question and the
 * example, and the flag comes before that choice.
 */
export function opening(topic: Topic, said: readonly (string | null)[] = []): Hint {
  const { unsure, isFirst } = topic;
  const isEverywhere = namePlaces(topic.places, topic.work) === placeWords.wholeEmail;
  const start = (isEverywhere && !isFirst && hint(1, topic)) || hint(0, topic);
  const isNew = isEverywhere && isFirst && said.length === 0;
  const text = isNew ? words.newHere : start.text;
  if (!unsure || said.some((one) => one?.includes(words.unsure.opening))) return { ...start, text };
  return { ...start, text: `${words.unsure.opening} ${text} ${words.unsure.fine}` };
}

/** Why the firm asks for this. Also in the junior's playbook (D-036). */
export const whyItMatters = ({ id, applies_to: type }: Rule): string =>
  reasons[id]?.why ?? words.why[type];

/** What a conversation says about the rule only at level 3. */
export function whyAndNext(rule: Rule): string[] {
  const { id, applies_to: type } = rule;
  const own = reasons[id];
  return [whyItMatters(rule), own ? words.lookFor[type](own.lookFor) : words.tryNext[type]];
}

function workedExample({ rule, unsure, work }: Topic): string {
  const good = shownExample(rule);
  const start = unsure ? words.unsure.example : words.example;
  const area = otherArea(good, work);
  const note = area ? [words.otherArea(area, reasons[rule.id]?.shape, unsure)] : [];
  const after = [...note, ...whyAndNext(rule)].join(" ");
  if (good.includes("\n")) return `${start}\n\n${good}\n\n${after}`;
  return `${start} “${good}”${/[.!?…]$/.test(good) ? "" : "."} ${after}`;
}
