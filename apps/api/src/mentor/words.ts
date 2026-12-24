/**
 * Every fixed sentence the mentor can say, in one place, so a person can review them against
 * docs/design/mentor-policy.md. They live here and not in the web app's en.json because they
 * are content, not labels: the API stores each message in the conversation and sends it as
 * text, next to replies written by the model (docs/design/api/conversations.md). The
 * questions for level 1 come from the playbook.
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
  endOfSheet: "the end of this sheet",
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
  pointer: (section: string, document: string) =>
    `Section ${section} of the ${document} is about this.`,
  example: "Here is one that works:",
  unsure: {
    opening: "I'm not sure about this one.",
    flag: (place: string) => `Could you look at ${place} again?`,
    pointer: (section: string, document: string) =>
      `Could you compare it with section ${section} of the ${document}?`,
    example: "Would something like this work better?",
  },
  /** Why it matters. General, because rules don't have a reason of their own yet. */
  why: {
    email:
      "Client emails get passed on, so each one has to hold up without you there to explain it.",
    workpaper:
      "Someone who wasn't on the job has to be able to follow this sheet without asking you.",
  } satisfies Record<WorkType, string>,
  tryNext: {
    email: "Next time you write to a client, check this before you send it.",
    workpaper: "On your next workpaper, check this before you hand it in.",
  } satisfies Record<WorkType, string>,
};

/** What the mentor says when the junior types something, revises or disagrees. */
export const replies = {
  fixed: "That works now.",
  /** The model found a problem, and later doesn't, on text that didn't change. */
  fineAfterAll: "I looked at this again, and it's fine as it is.",
  disputed: "Thanks. Someone will look at it. You can carry on.",
  /** What an admin decided. `goOn` only follows when there is something left to do. */
  upheld: "You were right, this is fine as it is. Thanks for telling us.",
  rejected: "Someone looked at this, and the rule does apply here. It was good to ask.",
  goOn: "Let's go on from here.",
  rightIdea: "Yes, that's it. Change it and check again.",
  /** For a finding the checker isn't certain about. */
  rightIdeaUnsure: "That could be it. If you agree, change it and check again.",
  wrong: "That isn't what this is about.",
  doesntKnow: "No problem.",
  cannotAnswer: "I can't answer that right now.",
  offTopic: {
    email: (place: string) => `I can only help with this email. Back to ${place}?`,
    workpaper: (place: string) => `I can only help with this workpaper. Back to ${place}?`,
  } satisfies Record<WorkType, (place: string) => string>,
  /** The offer of the next step, by the level it leads to. */
  offer: {
    1: "Want a question to think about?",
    2: "Want the section to read?",
    3: "Want to see a worked example?",
  },
};
