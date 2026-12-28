/**
 * Every fixed sentence the mentor can say, in one place, so a person can review them against
 * docs/design/mentor-policy.md. They live here and not in the web app's en.json because they
 * are content, not labels: the API stores each message in the conversation and sends it as
 * text, next to replies written by the model (docs/design/api/conversations.md). The
 * questions for level 1 come from the playbook, and what is said about one rule is in reasons.ts.
 */
import type { WorkType } from "@groundwork/core";

const ORDINALS =
  "first second third fourth fifth sixth seventh eighth ninth tenth eleventh twelfth".split(" ");
const nth = (what: string, index: number) =>
  ORDINALS[index] ? `the ${ORDINALS[index]} ${what}` : `${what} ${index + 1}`;
const list = (items: string[]) =>
  items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`;

/** Names of places. They say where, never what belongs there or that it is missing. */
export const places = {
  subject: "the subject line",
  wholeEmail: "the text of this email",
  greeting: "the greeting",
  signature: "the signature",
  endOfEmail: "the end of this email",
  manyInEmail: "the marked places in this email",
  paragraph: (index: number) => nth("paragraph", index),
  sentence: (index: number, paragraph: number) =>
    `${nth("sentence", index)} of ${nth("paragraph", paragraph)}`,
  objective: "the objective",
  conclusion: "the conclusion",
  endOfSheet: "the end of this workpaper",
  sections: {
    header: "the header",
    signoff: "the sign-off",
    table: "the table",
    totals: "the totals",
    legend: "the legend",
  },
  cells: (cells: string[], section: string) =>
    `${cells.length === 1 ? "cell" : "cells"} ${list(cells)} in ${section}`,
  manyCells: (section: string) => `the marked cells in ${section}`,
  together: list,
};

/** Levels 0, 2 and 3. `unsure` is the wording when the checker isn't certain: always asked. */
export const hints = {
  flag: (place: string) => `Take another look at ${place}.`,
  /** The first time a rule comes up, when there is no place to point at. */
  newHere: "Let's look at something we haven't talked about yet.",
  pointer: (section: string, document: string) =>
    `Section ${section} of the ${document} is about this.`,
  example: "Here is an example that works:",
  unsure: {
    /** Around the first message of a conversation, and never again in it. */
    opening: "I'm not sure that this is a problem.",
    /** Names the button. */
    fine: "If you think it's right, choose “It's fine as it is”.",
    flag: (place: string) => `Could you look at ${place} again?`,
    pointer: (place: string, section: string, document: string) =>
      `Could you read ${place} again, along with section ${section} of the ${document}?`,
    example: "Would something like this work better?",
  },
  /** The example is about another part of the accounts than the junior's work. */
  otherArea: (area: string, shape: string | undefined, unsure: boolean) =>
    `This example is about ${area}, but yours ${unsure ? "could" : "should"} have the same structure${
      shape ? `: ${shape}` : ""
    }.`,
  /** Followed by the rule's own `lookFor`. */
  lookFor: {
    email: (what: string) => `In your next client email, look for ${what}`,
    workpaper: (what: string) => `In your next workpaper, look for ${what}`,
  } satisfies Record<WorkType, (what: string) => string>,
  /** For a rule that has no reason of its own in reasons.ts, such as one an admin added. */
  why: {
    email: "Client emails are often forwarded, so each one has to make sense without you.",
    workpaper:
      "A colleague who wasn't on the engagement has to understand this workpaper without asking you.",
  } satisfies Record<WorkType, string>,
  tryNext: {
    email: "In your next client email, check this before you send it.",
    workpaper: "In your next workpaper, check this before you submit it.",
  } satisfies Record<WorkType, string>,
};

/** What the mentor says when the junior types something, revises or disagrees. */
export const replies = {
  fixed: "That works now.",
  /** The model found a problem, and later doesn't, on text that didn't change. */
  fineAfterAll: "I looked at this again, and it's fine as it is.",
  disputed: "An admin will look at this. You can carry on with your work.",
  /** What an admin decided. `goOn` only follows when there is something left to do. */
  upheld: "An admin agrees with you. This is fine as it is.",
  rejected: "An admin looked at this, and the rule applies here. Asking doesn't count against you.",
  goOn: "Let's go on from here.",
  rightIdea: "Yes, that's it. Change it and check again.",
  /** For a finding the checker isn't certain about. */
  rightIdeaUnsure: "Yes, that's worth changing. Change it and check again.",
  /** They named what can go wrong, but not yet what to do about it. */
  risk: (section: string) => `Yes, that's the risk. Section ${section} says how to prevent it.`,
  riskUnsure: (section: string) => `That could happen. Section ${section} says how to prevent it.`,
  /** Followed by what the rule's conversation is about (reasons.ts). */
  wrongAbout: (about: string) => `That isn't it: this is about ${about}.`,
  /** For a rule that has nothing in reasons.ts. */
  wrong: "That isn't what this is about.",
  /** The model's instructions (prompt.ts) still offer it this sentence. It is replaced. */
  oldRightIdeaUnsure: "That could be it. If you agree, change it and check again.",
  doesntKnow: "That's fine.",
  cannotAnswer: "I can't answer that right now.",
  offTopic: {
    email: (place: string) => `I can only help with this email. Shall we go back to ${place}?`,
    workpaper: (place: string) =>
      `I can only help with this workpaper. Shall we go back to ${place}?`,
  } satisfies Record<WorkType, (place: string) => string>,
  /** The offer of the next step, by the level it leads to. */
  offer: {
    1: "Want a question to think about?",
    2: "Want the section to read?",
    3: "Want to see a worked example?",
  },
};
