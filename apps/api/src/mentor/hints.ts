/**
 * The hint ladder's words, levels 0 to 3 (docs/design/mentor-policy.md). No model: templates
 * filled from the finding and the rule, and the rule's prepared question, word for word.
 */
import type { Rule } from "@groundwork/core";
import { type MentorWork, namePlaces, type Place } from "./place.js";
import type { Section } from "./section.js";
import { hints as words } from "./words.js";

export type Level = 0 | 1 | 2 | 3;

/** What one conversation is about: one rule, with all its places in the work. */
export type Topic = {
  rule: Rule;
  places: Place[];
  /** The checker isn't certain (a "question" finding), so nothing is stated. */
  unsure: boolean;
  work: MentorWork;
  /** The section of the firm's standard that the rule comes from. */
  section: Section;
  /** Which of the rule's prepared questions to show. The first by default. */
  question?: number;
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
  const say = (text: string) => (unsure ? `${words.unsure.opening} ${text}` : text);
  const where = [section.section, section.document.name] as const;
  switch (level) {
    case 0: {
      const place = namePlaces(topic.places, topic.work);
      return { level, text: say(unsure ? words.unsure.flag(place) : words.flag(place)) };
    }
    case 1: {
      const questions = rule.questions ?? [];
      const question = questions[(topic.question ?? 0) % questions.length];
      return question === undefined ? undefined : { level, text: say(question) };
    }
    case 2: {
      const text = unsure ? words.unsure.pointer(...where) : words.pointer(...where);
      return { level, text: say(text), section };
    }
    case 3:
      return { level, text: say(workedExample(rule, unsure)) };
  }
}

function workedExample(rule: Rule, unsure: boolean): string {
  const good = rule.examples.good.trim();
  const opening = unsure ? words.unsure.example : words.example;
  const after = `${words.why[rule.applies_to]} ${words.tryNext[rule.applies_to]}`;
  if (good.includes("\n")) return `${opening}\n\n${good}\n\n${after}`;
  return `${opening} “${good}”${/[.!?…]$/.test(good) ? "" : "."} ${after}`;
}
