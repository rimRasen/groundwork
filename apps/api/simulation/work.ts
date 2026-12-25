/**
 * The simulated juniors' work (M6.6): emails and workpapers in the style of the labelled set
 * (data/labelled, M1.3), built from parts. For every rule there is a right and a wrong part,
 * so a piece of work breaks exactly the rules it is told to break. Everything is invented.
 */
import type { EmailContent, WorkpaperContent } from "@groundwork/core";

export type Broken = ReadonlySet<string>;

const ENGAGEMENTS = {
  TWB: { code: "TWB-FY26", contacts: ["Rachel", "Ben"], other: "Northgate Logistics" },
  NGL: { code: "NGL-FY26", contacts: ["Sofia", "Marc"], other: "Tidewater Bakeries" },
  LPG: { code: "LPG-FY27", contacts: ["Hannah"], other: "Harrow Ceramics" },
} as const;
export type Client = keyof typeof ENGAGEMENTS;
export const CLIENTS = Object.keys(ENGAGEMENTS) as Client[];

export const EMAIL_TOPICS = [
  { area: "receivables", papers: "receivables ageing report" },
  { area: "inventory", papers: "signed inventory count sheets" },
  { area: "payables", papers: "supplier statements" },
  { area: "cash at bank", papers: "bank statements for both current accounts" },
  { area: "payroll", papers: "payroll summary" },
  { area: "fixed assets", papers: "fixed asset register" },
] as const;

/** What an email is about. This decides which rules apply, before any is broken. */
export type EmailPlan = {
  type: "email";
  client: Client;
  contact: number;
  topic: (typeof EMAIL_TOPICS)[number];
  asks: boolean;
  /** An amount from draft figures, in euros. */
  amount: number | null;
  attaches: boolean;
};

const DISCLAIMER =
  "These figures are draft, unaudited and subject to change. They should not be relied upon or shared outside your organisation.";
const NOTICE =
  "CONFIDENTIAL: This email and any attachments are intended only for the named recipient and may contain confidential information. If you have received it in error, please notify the sender and delete it.";

/** The wrong parts that only a model can judge. The scripted judge looks for exactly these. */
export const WRONG = {
  vagueRequest: "when you have a moment",
  background:
    "As you may remember, we were at your offices last week, and since then we have been going through our notes, which took longer than planned.",
  assurance: "is all fine, so you should not have any issues with the opinion",
  tone: "As I already told you, we cannot go on like this",
  legend: "Checked",
  conclusion: "Everything here looks fine, no issues.",
  exception: "There was a small difference.",
  selection: "We agreed a few of the entries in detail.",
  clientList: "We used the client's list as we received it.",
  tooFar: "What we did not look at is right as well.",
} as const;
export const ASKS = "Could you send";
/** In the right and in the wrong part: the sheet tested a selection, or used a client's list. */
export const SELECTS = "of the entries in detail.";
export const USES_LIST = "the client's list";
const VAGUE_OBJECTIVE = "testing.";

const euros = (amount: number) => `€${amount.toLocaleString("en-GB")}`;
const longDay = (date: Date) =>
  date.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });
const shortDay = (date: Date) => date.toLocaleDateString("de-DE", TWO_DIGITS);
const TWO_DIGITS = { day: "2-digit", month: "2-digit", year: "numeric" } as const;

export function writeEmail(
  plan: EmailPlan,
  sender: string,
  written: Date,
  broken: Broken,
): EmailContent {
  const { client, topic, amount } = plan;
  const { code, contacts, other } = ENGAGEMENTS[client];
  const contact = contacts[plan.contact % contacts.length] as string;
  const wrong = (rule: string) => broken.has(rule);
  const due = longDay(new Date(written.getTime() + 9 * 24 * 60 * 60 * 1000));
  const when = wrong("COMM-STR-02") ? WRONG.vagueRequest : `by ${due}`;
  const paragraphs = [
    `Dear ${contact},`,
    wrong("COMM-STR-03") && WRONG.background,
    plan.asks
      ? `${ASKS} the ${topic.papers} ${when}?`
      : `We have finished our questions about ${topic.area} for now.`,
    amount !== null && `Our proposed adjustment to ${topic.area} is ${euros(amount)}.`,
    amount !== null && !wrong("COMM-DIS-01") && DISCLAIMER,
    plan.attaches && "Please find attached our list of outstanding items.",
    wrong("COMM-DIS-02") && `Good news: ${topic.area} ${WRONG.assurance}.`,
    wrong("COMM-CONF-02") && `${other} had the same question last year.`,
    wrong("COMM-CONF-03") && "There is still a review note on this in our file.",
    wrong("COMM-TONE-01") && `${WRONG.tone}.`,
    wrong("COMM-TONE-02") ? "Thx for your help!!" : "Thank you for your help.",
    "Kind regards,",
    wrong("COMM-STR-05")
      ? sender
      : `${sender}\nAudit Intern\nQuillmont & Ashe LLP\n+44 20 7946 0321`,
    !wrong("COMM-CONF-01") && NOTICE,
  ];
  const about = `${topic.area[0]?.toUpperCase()}${topic.area.slice(1)}`;
  return {
    to: { type: "client", client, name: contact },
    subject: wrong("COMM-STR-01") ? about : `[${code}] ${about}`,
    body: paragraphs.filter((one) => one !== false).join("\n\n"),
    attachments: plan.attaches && !wrong("COMM-STR-04") ? [`Outstanding items ${code}.pdf`] : [],
  };
}

export const engagementOf = (client: Client) => ENGAGEMENTS[client].code;

/** Only this engagement has an index of workpapers. */
export const WORKPAPER_ENGAGEMENT = ENGAGEMENTS.TWB.code;

export const WORKPAPER_TOPICS = [
  {
    reference: "C-1",
    area: "cash at bank",
    lines: ["Current account 1", "Current account 2", "Petty cash"],
    papers: ["C-2", "C-2", "C-3"],
    documents: ["Bank statement p.1", "Bank statement p.2", "Cash count sheet"],
  },
  {
    reference: "D-1",
    area: "trade receivables",
    lines: ["Wholesale customers", "Retail customers", "Other customers"],
    papers: ["D-2", "D-3", "D-2"],
    documents: ["Sales ledger p.4", "Sales ledger p.9", "Sales ledger p.12"],
  },
  {
    reference: "E-1",
    area: "inventory",
    lines: ["Flour and grain", "Packaging", "Finished goods"],
    papers: ["E-2", "E-2", "E-2"],
    documents: ["Count sheet 3", "Count sheet 7", "Count sheet 11"],
  },
  {
    reference: "F-1",
    area: "trade payables",
    lines: ["Ingredient suppliers", "Energy suppliers", "Other suppliers"],
    papers: ["F-2", "F-2", "F-2"],
    documents: ["Purchase ledger p.2", "Purchase ledger p.6", "Purchase ledger p.8"],
  },
] as const;

export type WorkpaperPlan = {
  type: "workpaper";
  topic: (typeof WORKPAPER_TOPICS)[number];
  /** The audited amounts of the three lines, in euros. */
  amounts: readonly [number, number, number];
  /** Sources are other workpapers of the file, not documents. */
  refers: boolean;
  /** A real difference on the second line, in euros. */
  difference: number | null;
};

/** The end of the year the simulated firm audits (history.ts puts it in the register). */
export const PERIOD_END = "2026-03-31";
const PERIOD = "31.03.2026";
const FIRST_LINE = 10;

export function writeWorkpaper(
  plan: WorkpaperPlan,
  initials: string,
  written: Date,
  broken: Broken,
): WorkpaperContent {
  const { topic, amounts } = plan;
  const wrong = (rule: string) => broken.has(rule);
  const difference = plan.difference ?? 0;
  const lines = topic.lines.map((description, i) => {
    const audited = amounts[i] as number;
    const real = i === 1 ? difference : 0;
    // A slip in the first line: the figures differ, and the difference says that they don't.
    const slip = i === 0 && wrong("WP-ACC-02") ? 90 : 0;
    const source = (plan.refers ? topic.papers : topic.documents)[i] as string;
    return {
      row: FIRST_LINE + i,
      description,
      source: i === 2 && wrong("WP-REF-03") ? "" : i === 0 && wrong("WP-REF-04") ? "C-7" : source,
      per_client: audited + real + slip,
      per_audit: audited,
      difference: real,
      tick: real !== 0 ? "X" : i === 2 && wrong("WP-TICK-01") ? "*" : "✓",
    };
  });
  const sum = (column: "per_client" | "per_audit" | "difference") =>
    lines.reduce((total, line) => total + line[column], 0);
  const total = sum("per_audit");
  const legend = [
    ["✓", wrong("WP-TICK-02") ? WRONG.legend : "Agreed to the source without exception"],
    ["^", "Added up again"],
    ["T", "Agreed to the trial balance (B-1)"],
    ...(difference !== 0 ? [["X", "Differs from the source, see the conclusion"]] : []),
  ] as [string, string][];
  const conclusion = [
    "The client's list has 120 entries.",
    wrong("WP-EVID-01") ? WRONG.selection : `We agreed every tenth ${SELECTS}`,
    wrong("WP-EVID-02")
      ? WRONG.clientList
      : `We agreed ${USES_LIST} to its ledger and to the documents before we used it.`,
    difference !== 0 &&
      (wrong("WP-CONC-03")
        ? WRONG.exception
        : `One difference of ${euros(difference)} on ${topic.lines[1]} was booked by the client a month late; it is below the clearly trivial threshold (A-2) and no adjustment is proposed.`),
    wrong("WP-CONC-02")
      ? WRONG.conclusion
      : `Based on the work performed, the ${topic.area} balance of ${euros(total)} at 31 March 2026 exists and is complete.`,
    wrong("WP-CONC-04") && WRONG.tooFar,
  ];
  const name = `${topic.area[0]?.toUpperCase()}${topic.area.slice(1)}`;
  const today = shortDay(written);
  return {
    header: {
      client: "Tidewater Bakeries Ltd",
      period_end: wrong("WP-REF-01") ? "" : PERIOD,
      reference: topic.reference,
      title: `${name}: lead schedule`,
      objective: wrong("WP-REF-02")
        ? `${name} ${VAGUE_OBJECTIVE}`
        : `To confirm that the ${topic.area} balance at 31 March 2026 exists and is complete by agreeing each line to its source.`,
    },
    signoff: {
      preparer: { initials, date: wrong("WP-SIGN-01") ? "" : today },
      reviewer: wrong("WP-SIGN-02") ? { initials, date: today } : { initials: "", date: "" },
    },
    lines,
    totals: {
      row: 13,
      per_client: sum("per_client") + (wrong("WP-ACC-01") ? 1_000 : 0),
      per_audit: total,
      difference: sum("difference"),
      tick: "^",
    },
    trial_balance: {
      row: 14,
      reference: "B-1",
      amount: total + (wrong("WP-ACC-03") ? 2_000 : 0),
      tick: "T",
    },
    unreconciled: { row: 15, amount: 0 },
    legend: legend.map(([symbol, meaning], i) => ({ row: 18 + i, symbol, meaning })),
    conclusion: {
      row: 24,
      text: wrong("WP-CONC-01") ? "" : conclusion.filter((one) => one !== false).join(" "),
    },
  };
}
export { VAGUE_OBJECTIVE };
