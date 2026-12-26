/**
 * What the mentor says about one rule of the firm's playbook (D-030): why it matters and what
 * to look for next time (level 3), and what the conversation is about, for someone who guessed
 * wrong. By rule id. A rule that isn't here gets the general sentences of words.ts; a test
 * asks for an entry for every rule in data/firm/playbook.yaml.
 */
export type Reason = {
  /** A whole sentence. The mentor says it only with the worked example, but juniors can read
   * it in the playbook too (D-036). */
  why: string;
  /** Follows "… look for". Only shown with the worked example. */
  lookFor: string;
  /** Follows "this is about". Shown at any level, so it names the reader or the effect and
   * never what the rule asks for: the leak guard's code checks it in a test. */
  about: string;
  /** What the example shows, whatever it is about. */
  shape?: string;
};

export const reasons: Record<string, Reason> = {
  "COMM-STR-01": {
    why: "The client may search for this email in three months, and the code is what finds it.",
    lookFor: "the engagement code at the start of the subject.",
    about: "how the client finds this email again in three months",
  },
  "COMM-STR-02": {
    why: "Without a date, nobody can say when it is late.",
    lookFor: "what you need, for which period, by which day.",
    about: "what the client can do with this email alone",
  },
  "COMM-STR-03": {
    why: "A busy reader may stop after two sentences.",
    lookFor: "your request in the first two sentences.",
    about: "what a client in a hurry takes from this email",
  },
  "COMM-STR-04": {
    why: "The client looks for the file first, and has to write back if it isn't there.",
    lookFor: "the word “attached”, and then for the file itself.",
    about: "what the client does right after reading this",
  },
  "COMM-STR-05": {
    why: "The client has to know who is writing and how to reach you.",
    lookFor: "your full name, your role, the firm's name and a phone number.",
    about: "what somebody who has never met you makes of this email",
  },
  "COMM-DIS-01": {
    why: "Draft figures change, and the reader can't see that they are drafts.",
    lookFor: "every amount: is it final?",
    about: "what a reader might do with what this email says",
  },
  "COMM-DIS-02": {
    why: "Only the signed report may say that figures are right, and a client could quote you.",
    lookFor: "words like fine, correct, no issues.",
    about: "what the client could tell other people after reading this",
  },
  "COMM-CONF-01": {
    why: "An email can reach the wrong person, and the notice tells them what to do.",
    lookFor: "the notice below your signature, word for word.",
    about: "what happens if this email reaches the wrong person",
  },
  "COMM-CONF-02": {
    why: "Every client trusts us not to talk about them, also not in passing.",
    lookFor: "names and hints that fit only one company.",
    about: "what a competitor could learn from this email",
  },
  "COMM-CONF-03": {
    why: "The client can't open our files and will wonder what is wrong.",
    lookFor: "references and words that only we use.",
    about: "what the client understands when reading this",
  },
  "COMM-TONE-01": {
    why: "Someone who feels blamed answers the tone, and not your question.",
    lookFor: "words that sound like blame, pressure or sarcasm.",
    about: "how the client feels after reading this",
  },
  "COMM-TONE-02": {
    why: "The email stays in the client's files and speaks for the whole firm.",
    lookFor: "abbreviations, emojis and double exclamation marks.",
    about: "the impression this email gives of us",
  },
  "WP-REF-01": {
    why: "Without these details, nobody can tell which client and which year a sheet belongs to.",
    lookFor: "empty fields at the top of the sheet.",
    about: "what a reader can tell about this sheet in two years",
    shape: "every field is filled in",
  },
  "WP-REF-02": {
    why: "Without a clear objective, nobody can say whether the work was enough.",
    lookFor: "which balance you test, and what the test is meant to show.",
    about: "what a colleague learns from reading this",
    shape: "which balance, and what the test is meant to show",
  },
  "WP-REF-03": {
    why: "Nobody can repeat a test without knowing where the figure came from.",
    lookFor: "empty cells in the source column.",
    about: "whether a reviewer can repeat your work here",
    shape: "a document for every figure",
  },
  "WP-REF-04": {
    why: "A reviewer who follows a reference has to find the sheet behind it.",
    lookFor: "references that aren't in the engagement index.",
    about: "what a reviewer finds when they follow this line back",
  },
  "WP-SIGN-01": {
    why: "A reviewer has to know who did the work and when it was finished.",
    lookFor: "your initials and the date you finished.",
    about: "who could answer a question about this sheet in two years",
  },
  "WP-SIGN-02": {
    why: "Initials there tell everyone that a second person has looked at the work.",
    lookFor: "reviewer fields that you filled in yourself.",
    about: "what the next person believes has already happened",
  },
  "WP-TICK-01": {
    why: "A mark that nobody can look up says nothing about your work.",
    lookFor: "every symbol you used: is it in the legend?",
    about: "what a new colleague can tell from this sheet alone",
  },
  "WP-TICK-02": {
    why: "A word like “OK” tells a reviewer that you were satisfied, not what you did.",
    lookFor: "a verb and a document in every entry.",
    about: "what a reviewer learns from this",
    shape: "what was done, and with which document",
  },
  "WP-ACC-01": {
    why: "Whoever uses a wrong total carries the error on.",
    lookFor: "totals typed in instead of calculated.",
    about: "whether a reviewer can rely on this figure",
  },
  "WP-ACC-02": {
    why: "A wrong difference can hide a real one.",
    lookFor: "differences typed in instead of calculated.",
    about: "what this line tells someone who reads it from left to right",
  },
  "WP-ACC-03": {
    why: "The accounts are built from the trial balance, so a reader has to see any gap to it.",
    lookFor: "a total that differs from the trial balance without saying so.",
    about: "what a reviewer asks about this part of the sheet",
  },
  "WP-CONC-01": {
    why: "Many readers go to the conclusion first, and without one the work has no result.",
    lookFor: "the last lines: do they say what the work showed?",
    about: "what someone with one minute takes away from this sheet",
    shape: "the balance, and what the work showed",
  },
  "WP-CONC-02": {
    why: "A partner has to see from the conclusion alone whether the objective was met.",
    lookFor: "the balance, its amount and an answer to the objective.",
    about: "what a partner can decide after reading this part",
    shape: "the balance, its amount and an answer to the objective",
  },
  "WP-CONC-03": {
    why: "Someone who reads only the conclusion would think there was no difference.",
    lookFor: "every X and every difference: is it in the conclusion?",
    about: "what the conclusion leaves open",
    shape: "amount, reason, what was done",
  },
  "WP-CONC-04": {
    why: "Readers rely on the conclusion, also for the part that nobody tested.",
    lookFor: "the amount you tested: does the conclusion claim more?",
    about: "what a partner would rely on after reading this",
    shape: "what was tested, and where the rest is",
  },
  "WP-EVID-01": {
    why: "Nobody can repeat a test without knowing which items you took.",
    lookFor: "which items you tested, how you chose them and out of how many.",
    about: "what a reviewer might ask you next year",
  },
  "WP-EVID-02": {
    why: "If the client's report is wrong or incomplete, so is every figure taken from it.",
    lookFor: "reports from the client: does the sheet say how you tested them?",
    about: "how far a reviewer would trust this line",
  },
};
