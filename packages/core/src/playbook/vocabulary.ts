/**
 * The fixed vocabulary rules may use (D-011): work types, conditions for when a rule
 * applies, where findings point, and the deterministic check functions. Adding a word
 * here is a contract change.
 */

export const WORK_TYPES = ["email", "workpaper"] as const;
export type WorkType = (typeof WORK_TYPES)[number];

export const SEVERITIES = ["critical", "major", "minor"] as const;
export type Severity = (typeof SEVERITIES)[number];

/** Named conditions for `applies_when.when`. All listed conditions must hold. */
export const CONDITIONS = {
  recipient_is_client: "email",
  body_contains_amount: "email",
  audit_report_unsigned: "email",
  body_mentions_attachment: "email",
  has_workpaper_references: "workpaper",
  has_tick_marks: "workpaper",
  has_legend_entries: "workpaper",
  has_conclusion: "workpaper",
  has_exceptions: "workpaper",
} as const satisfies Record<string, WorkType>;
export type Condition = keyof typeof CONDITIONS;

/** How many opportunities a rule yields per check: one per work item, or one per table line. */
export const SCOPES = ["item", "each_line"] as const;
export type Scope = (typeof SCOPES)[number];

/** Where a finding points, so the interface can highlight it. */
export const LOCATIONS = {
  "email.subject": "email",
  "email.body": "email",
  "email.signature": "email",
  "email.footer": "email",
  "email.attachments": "email",
  "wp.header": "workpaper",
  "wp.header.objective": "workpaper",
  "wp.signoff.preparer": "workpaper",
  "wp.signoff.reviewer": "workpaper",
  "wp.lines": "workpaper",
  "wp.lines.tick": "workpaper",
  "wp.totals": "workpaper",
  "wp.legend": "workpaper",
  "wp.conclusion": "workpaper",
} as const satisfies Record<string, WorkType>;
export type Location = keyof typeof LOCATIONS;

/** Deterministic check functions (implemented in M4.2 and M4.3), with the work type each reads. */
export const CHECK_FUNCTIONS = {
  subject_matches: "email",
  has_attachments: "email",
  signature_block_complete: "email",
  body_contains_text: "email",
  ends_with_text: "email",
  mentions_other_client: "email",
  contains_internal_material: "email",
  contains_informal_language: "email",
  header_complete: "workpaper",
  lines_have_source: "workpaper",
  cross_references_exist: "workpaper",
  preparer_signed: "workpaper",
  reviewer_signoff_valid: "workpaper",
  tick_marks_in_legend: "workpaper",
  totals_foot: "workpaper",
  lines_cross_foot: "workpaper",
  agrees_to_trial_balance: "workpaper",
  conclusion_present: "workpaper",
} as const satisfies Record<string, WorkType>;
export type CheckFunction = keyof typeof CHECK_FUNCTIONS;
