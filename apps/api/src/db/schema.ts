/**
 * The database schema (contract, M2.5). Explained in docs/design/schema.md.
 * drizzle-kit reads this file to generate migrations into `apps/api/drizzle/`.
 *
 * Every table has row-level security. The policies use the functions created in migration
 * 0001 (`app_role()`, `app_manages()`, ...), which read the user and organization the API
 * sets for each request. The database, not the API, decides which rows a person can see.
 */
import type { Rule } from "@groundwork/core";
import { type SQL, sql } from "drizzle-orm";
import {
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  type PgTable,
  pgEnum,
  pgPolicy,
  pgTable,
  real,
  smallint,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

// --- Fixed words ---------------------------------------------------------------------

export const role = pgEnum("role", ["junior", "manager", "admin"]);
export type Role = (typeof role.enumValues)[number];
export const workType = pgEnum("work_type", ["email", "workpaper"]);
export const workItemStatus = pgEnum("work_item_status", ["draft", "submitted", "closed"]);
export const checkTrigger = pgEnum("check_trigger", ["check", "submit"]);
export const checkStatus = pgEnum("check_status", ["running", "done", "failed"]);
/** A `question` is a low-confidence finding: the mentor asks instead of asserting. */
export const findingKind = pgEnum("finding_kind", ["problem", "question"]);
export const threadState = pgEnum("thread_state", ["open", "waiting", "disputed", "closed"]);
export const messageAuthor = pgEnum("message_author", ["mentor", "junior"]);
export const messageSource = pgEnum("message_source", ["template", "generated", "typed"]);
export const disputeStatus = pgEnum("dispute_status", ["open", "upheld", "rejected"]);
export const evidenceKind = pgEnum("evidence_kind", ["first_draft", "coaching", "practice"]);
export const evidenceResult = pgEnum("evidence_result", ["correct", "error"]);
export const evidenceStatus = pgEnum("evidence_status", ["counted", "corrected", "not_scored"]);
export const outcome = pgEnum("outcome", [
  "fixed_after_flag",
  "fixed_after_question",
  "fixed_after_pointer",
  "revealed",
  "short_on_time",
  "overridden",
  "disputed_upheld",
  "disputed_rejected",
  /** An uncertain question the junior closed. It counts in no number. */
  "fine_as_it_is",
]);
export const trend = pgEnum("trend", [
  "improving",
  "slipping",
  "no_clear_change",
  "not_enough_evidence",
]);
export const reportState = pgEnum("report_state", ["draft", "shared", "commented", "final"]);
/** What the junior would do with an AI's draft (M15.2). */
export const draftDecision = pgEnum("draft_decision", ["send", "fix", "reject"]);
export const certainty = pgEnum("certainty", ["not_sure", "fairly_sure", "very_sure"]);
export const viewedThing = pgEnum("viewed_thing", ["junior_page", "report"]);

// --- Building blocks -----------------------------------------------------------------

const id = () => uuid().primaryKey().defaultRandom();
const at = () => timestamp({ withTimezone: true });
const createdAt = () => at().notNull().defaultNow();
const organizationId = () =>
  uuid()
    .notNull()
    .references(() => organizations.id, { onDelete: "cascade" });
const juniorId = () =>
  uuid()
    .notNull()
    .references(() => users.id, { onDelete: "cascade" });

/** The row belongs to the request's organization, and the user is a member of it. */
const inOrganization = sql`organization_id = app_organization_id() and app_role() is not null`;
/** Background jobs act per organization and are not a person. */
const system = sql`(app_is_system() and organization_id = app_organization_id())`;
const isAdmin = sql`(${inOrganization} and app_role() = 'admin')`;
const isOwner = sql`(${inOrganization} and junior_id = app_user_id())`;

const read = (name: string, using: SQL) => pgPolicy(name, { for: "select", using });
const write = (name: string, using: SQL) => pgPolicy(name, { for: "all", using, withCheck: using });

/** Shared by the organization: every member reads, admins and jobs write. */
const sharedPolicies = () => [
  read("members_read", sql`${inOrganization}`),
  write("admins_write", sql`${isAdmin} or ${system}`),
];
/** Belongs to one junior: nobody else reads it, their manager included (D-013). */
const juniorOnly = () => write("owner_only", sql`${isOwner} or ${system}`);

// --- People --------------------------------------------------------------------------

export const organizations = pgTable(
  "organizations",
  {
    id: id(),
    name: text().notNull(),
    slug: text().notNull().unique(),
    createdAt: createdAt(),
  },
  () => [
    read(
      "members_read",
      sql`(id = app_organization_id() and app_role() is not null) or app_is_system()`,
    ),
    read("sign_in_reads", sql`app_is_auth()`),
  ],
);

export const users = pgTable(
  "users",
  {
    id: id(),
    name: text().notNull(),
    email: text().notNull().unique(),
    emailVerified: boolean().notNull().default(false),
    image: text(),
    createdAt: createdAt(),
    updatedAt: createdAt(),
  },
  () => [
    read("colleagues_read", sql`id = app_user_id() or app_same_organization(id)`),
    read("sign_in_reads", sql`app_is_auth()`),
    pgPolicy("admins_add", { for: "insert", withCheck: sql`app_role() = 'admin'` }),
    pgPolicy("admins_delete", {
      for: "delete",
      using: sql`app_role() = 'admin' and app_same_organization(id)`,
    }),
  ],
);

export const members = pgTable(
  "members",
  {
    id: id(),
    organizationId: organizationId(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    role: role().notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    unique().on(t.organizationId, t.userId),
    index().on(t.userId),
    ...sharedPolicies(),
    read("sign_in_reads", sql`app_is_auth()`),
  ],
);

export const managerAssignments = pgTable(
  "manager_assignments",
  {
    id: id(),
    organizationId: organizationId(),
    managerId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    juniorId: juniorId(),
    createdAt: createdAt(),
  },
  (t) => [
    unique().on(t.organizationId, t.managerId, t.juniorId),
    index().on(t.juniorId),
    ...sharedPolicies(),
  ],
);

// --- Signing in (Better Auth, M3.1) ----------------------------------------------------

/**
 * These rows belong to a person, not an organization. Only the sign-in connection
 * (app.actor = 'auth') can read them, so no ordinary query can reach a password hash.
 */
const signInOnly = () => write("sign_in_only", sql`app_is_auth()`);
const userId = () =>
  uuid()
    .notNull()
    .references(() => users.id, { onDelete: "cascade" });

export const sessions = pgTable(
  "sessions",
  {
    id: id(),
    userId: userId(),
    token: text().notNull().unique(),
    expiresAt: at().notNull(),
    ipAddress: text(),
    userAgent: text(),
    createdAt: createdAt(),
    updatedAt: createdAt(),
  },
  (t) => [index().on(t.userId), signInOnly()],
);

export const accounts = pgTable(
  "accounts",
  {
    id: id(),
    userId: userId(),
    accountId: text().notNull(),
    providerId: text().notNull(),
    accessToken: text(),
    refreshToken: text(),
    idToken: text(),
    accessTokenExpiresAt: at(),
    refreshTokenExpiresAt: at(),
    scope: text(),
    /** The password hash. */
    password: text(),
    createdAt: createdAt(),
    updatedAt: createdAt(),
  },
  (t) => [index().on(t.userId), signInOnly()],
);

export const verifications = pgTable(
  "verifications",
  {
    id: id(),
    identifier: text().notNull(),
    value: text().notNull(),
    expiresAt: at().notNull(),
    createdAt: createdAt(),
    updatedAt: createdAt(),
  },
  (t) => [index().on(t.identifier), signInOnly()],
);

// --- The firm: what the deterministic checks look things up in -----------------------

export const clients = pgTable(
  "clients",
  {
    id: id(),
    organizationId: organizationId(),
    code: text().notNull(),
    name: text().notNull(),
  },
  (t) => [unique().on(t.organizationId, t.code), ...sharedPolicies()],
);

export const engagements = pgTable(
  "engagements",
  {
    id: id(),
    organizationId: organizationId(),
    clientId: uuid()
      .notNull()
      .references(() => clients.id, { onDelete: "cascade" }),
    code: text().notNull(),
    periodEnd: date().notNull(),
    /** Empty until the audit report is signed (D-022). */
    auditReportSignedOn: date(),
  },
  (t) => [unique().on(t.organizationId, t.code), ...sharedPolicies()],
);

export const engagementWorkpapers = pgTable(
  "engagement_workpapers",
  {
    id: id(),
    organizationId: organizationId(),
    engagementId: uuid()
      .notNull()
      .references(() => engagements.id, { onDelete: "cascade" }),
    reference: text().notNull(),
    title: text().notNull(),
  },
  (t) => [unique().on(t.engagementId, t.reference), ...sharedPolicies()],
);

export const firmStaff = pgTable(
  "firm_staff",
  {
    id: id(),
    organizationId: organizationId(),
    name: text().notNull(),
    initials: text().notNull(),
    /** Staff who use Groundwork; their staff entry goes when their account does. */
    userId: uuid().references(() => users.id, { onDelete: "cascade" }),
  },
  (t) => [unique().on(t.organizationId, t.initials), ...sharedPolicies()],
);

// --- Playbook (docs/design/playbook.md) ------------------------------------------------

export const playbookDocuments = pgTable(
  "playbook_documents",
  {
    id: id(),
    organizationId: organizationId(),
    key: text().notNull(),
    path: text().notNull(),
    /** What the mentor calls it, "Client Communication Standard". The key until it is known. */
    name: text().notNull(),
  },
  (t) => [unique().on(t.organizationId, t.key), ...sharedPolicies()],
);

/** The text of a standard, by section: what the junior reads at hint level 2. */
export const playbookSections = pgTable(
  "playbook_sections",
  {
    id: id(),
    organizationId: organizationId(),
    documentId: uuid()
      .notNull()
      .references(() => playbookDocuments.id, { onDelete: "cascade" }),
    /** As written in the standard and in a rule's source: "2.2". */
    section: text().notNull(),
    title: text().notNull(),
    /** Markdown. */
    text: text().notNull(),
  },
  (t) => [unique().on(t.documentId, t.section), ...sharedPolicies()],
);

export const skills = pgTable(
  "skills",
  {
    id: id(),
    organizationId: organizationId(),
    key: text().notNull(),
    area: text().notNull(),
    name: text().notNull(),
    description: text().notNull(),
  },
  (t) => [unique().on(t.organizationId, t.key), ...sharedPolicies()],
);

export const rules = pgTable(
  "rules",
  {
    id: id(),
    organizationId: organizationId(),
    key: text().notNull(),
    enabled: boolean().notNull().default(true),
    createdAt: createdAt(),
  },
  (t) => [unique().on(t.organizationId, t.key), ...sharedPolicies()],
);

export const ruleVersions = pgTable(
  "rule_versions",
  {
    id: id(),
    organizationId: organizationId(),
    ruleId: uuid()
      .notNull()
      .references(() => rules.id, { onDelete: "cascade" }),
    version: integer().notNull(),
    skillId: uuid()
      .notNull()
      .references(() => skills.id),
    /** The whole rule, with `$constant` values filled in. */
    content: jsonb().$type<Rule>().notNull(),
    /** Whether results count in skill rates; false until the rule meets its target (D-019). */
    scored: boolean().notNull().default(false),
    createdBy: uuid().references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [unique().on(t.ruleId, t.version), ...sharedPolicies()],
);

// --- A junior's work (junior-only) ------------------------------------------------------

export const workItems = pgTable(
  "work_items",
  {
    id: id(),
    organizationId: organizationId(),
    juniorId: juniorId(),
    engagementId: uuid()
      .notNull()
      .references(() => engagements.id),
    type: workType().notNull(),
    status: workItemStatus().notNull().default("draft"),
    /** The junior's optional mark that another AI tool helped (D-020). Never a score. */
    aiAssisted: boolean().notNull().default(false),
    createdAt: createdAt(),
    updatedAt: createdAt(),
    submittedAt: at(),
    closedAt: at(),
    /** Set when the retention job has cleared the text of this item (D-013, M3.8). */
    textClearedAt: at(),
  },
  (t) => [index().on(t.juniorId, t.updatedAt), juniorOnly()],
);

export const workItemRevisions = pgTable(
  "work_item_revisions",
  {
    id: id(),
    organizationId: organizationId(),
    juniorId: juniorId(),
    workItemId: uuid()
      .notNull()
      .references(() => workItems.id, { onDelete: "cascade" }),
    number: integer().notNull(),
    /** The email or parsed workpaper; empty once the text has been cleared. */
    content: jsonb(),
    /** The revision of the first check: the skill signal. At most one per work item. */
    isFirstDraft: boolean().notNull().default(false),
    createdAt: createdAt(),
  },
  (t) => [
    unique().on(t.workItemId, t.number),
    uniqueIndex("one_first_draft").on(t.workItemId).where(sql`is_first_draft`),
    juniorOnly(),
    read("admins_read_disputed", sql`${isAdmin} and app_revision_disputed(id)`),
  ],
);

/** What the junior marked as wrong before the first check (M5.8). */
export const selfReviews = pgTable(
  "self_reviews",
  {
    id: id(),
    organizationId: organizationId(),
    juniorId: juniorId(),
    workItemId: uuid()
      .notNull()
      .unique()
      .references(() => workItems.id, { onDelete: "cascade" }),
    looksClean: boolean().notNull(),
    marks: jsonb(),
    createdAt: createdAt(),
  },
  () => [juniorOnly()],
);

export const checks = pgTable(
  "checks",
  {
    id: id(),
    organizationId: organizationId(),
    juniorId: juniorId(),
    revisionId: uuid()
      .notNull()
      .references(() => workItemRevisions.id, { onDelete: "cascade" }),
    trigger: checkTrigger().notNull(),
    status: checkStatus().notNull().default("running"),
    createdAt: createdAt(),
    /** Set again by a retry. A check that runs for too long counts as failed (check-view.ts). */
    startedAt: createdAt(),
    finishedAt: at(),
  },
  (t) => [index().on(t.revisionId), juniorOnly()],
);

/** One time a rule applied to a piece of work, followed or not. */
export const opportunities = pgTable(
  "opportunities",
  {
    id: id(),
    organizationId: organizationId(),
    juniorId: juniorId(),
    checkId: uuid()
      .notNull()
      .references(() => checks.id, { onDelete: "cascade" }),
    ruleVersionId: uuid()
      .notNull()
      .references(() => ruleVersions.id),
    /** For `each_line` rules only. */
    linesTotal: integer(),
    linesFailed: integer(),
  },
  (t) => [unique().on(t.checkId, t.ruleVersionId), juniorOnly()],
);

export const findings = pgTable(
  "findings",
  {
    id: id(),
    organizationId: organizationId(),
    juniorId: juniorId(),
    checkId: uuid()
      .notNull()
      .references(() => checks.id, { onDelete: "cascade" }),
    ruleVersionId: uuid()
      .notNull()
      .references(() => ruleVersions.id),
    kind: findingKind().notNull(),
    location: text().notNull(),
    /** Where exactly: text offsets in an email, or cells in a workpaper. */
    span: jsonb().$type<{ start: number; end: number } | { cells: string[] }>(),
    quote: text(),
    /** Set for AI-judged rules only. */
    confidence: real(),
  },
  (t) => [
    index().on(t.checkId),
    juniorOnly(),
    read("admins_read_disputed", sql`${isAdmin} and app_finding_disputed(id)`),
  ],
);

// --- Coaching (junior-only) -------------------------------------------------------------

/** One conversation: one rule in one work item, with all its places (D-010). */
export const mentorThreads = pgTable(
  "mentor_threads",
  {
    id: id(),
    organizationId: organizationId(),
    juniorId: juniorId(),
    workItemId: uuid()
      .notNull()
      .references(() => workItems.id, { onDelete: "cascade" }),
    ruleId: uuid()
      .notNull()
      .references(() => rules.id),
    /** The version whose words the mentor uses: that of the newest check that found it. */
    ruleVersionId: uuid()
      .notNull()
      .references(() => ruleVersions.id),
    state: threadState().notNull().default("open"),
    /** The highest hint level shown so far: 0 flag, 1 question, 2 pointer, 3 reveal. */
    level: smallint().notNull().default(0),
    outcome: outcome(),
    createdAt: createdAt(),
    closedAt: at(),
  },
  (t) => [
    unique().on(t.workItemId, t.ruleId),
    check("level_0_to_3", sql`level between 0 and 3`),
    check("closed_has_outcome", sql`(state = 'closed') = (outcome is not null)`),
    juniorOnly(),
  ],
);

export const mentorMessages = pgTable(
  "mentor_messages",
  {
    id: id(),
    organizationId: organizationId(),
    juniorId: juniorId(),
    threadId: uuid()
      .notNull()
      .references(() => mentorThreads.id, { onDelete: "cascade" }),
    author: messageAuthor().notNull(),
    level: smallint().notNull(),
    source: messageSource().notNull(),
    body: text(),
    createdAt: createdAt(),
  },
  (t) => [index().on(t.threadId, t.createdAt), juniorOnly()],
);

export const disputes = pgTable(
  "disputes",
  {
    id: id(),
    organizationId: organizationId(),
    juniorId: juniorId(),
    findingId: uuid()
      .notNull()
      .unique()
      .references(() => findings.id, { onDelete: "cascade" }),
    reason: text(),
    status: disputeStatus().notNull().default("open"),
    decidedBy: uuid().references(() => users.id, { onDelete: "set null" }),
    decidedAt: at(),
    createdAt: createdAt(),
  },
  () => [juniorOnly(), write("admins_decide", isAdmin)],
);

// --- Evidence and skills (docs/design/skill-model.md) -------------------------------------

export const evidenceEvents = pgTable(
  "evidence_events",
  {
    id: id(),
    organizationId: organizationId(),
    juniorId: juniorId(),
    skillId: uuid()
      .notNull()
      .references(() => skills.id),
    ruleId: uuid()
      .notNull()
      .references(() => rules.id),
    ruleVersionId: uuid()
      .notNull()
      .references(() => ruleVersions.id),
    /** Empty for practice exercises. */
    workItemId: uuid().references(() => workItems.id, { onDelete: "cascade" }),
    checkId: uuid().references(() => checks.id, { onDelete: "cascade" }),
    threadId: uuid().references(() => mentorThreads.id, { onDelete: "cascade" }),
    kind: evidenceKind().notNull(),
    result: evidenceResult(),
    outcome: outcome(),
    linesTotal: integer(),
    linesFailed: integer(),
    status: evidenceStatus().notNull().default("counted"),
    occurredAt: at().notNull(),
  },
  (t) => [
    index().on(t.juniorId, t.skillId, t.occurredAt),
    // Running the same step twice can't count anything twice.
    uniqueIndex("first_draft_once").on(t.workItemId, t.ruleId).where(sql`kind = 'first_draft'`),
    uniqueIndex("coaching_outcome_once").on(t.threadId, t.outcome).where(sql`kind = 'coaching'`),
    check(
      "result_or_outcome",
      sql`case when kind = 'coaching' then outcome is not null and result is null
        else result is not null and outcome is null end`,
    ),
    // Compared as text: the migration that adds the value can't use it yet.
    check("fine_as_it_is_never_counts", sql`outcome::text <> 'fine_as_it_is'`),
    juniorOnly(),
  ],
);

/**
 * Month-end numbers per junior and skill: what managers see. Holds nothing about coaching
 * (hints needed, short on time), because that is for the junior only.
 */
export const skillSnapshots = pgTable(
  "skill_snapshots",
  {
    id: id(),
    organizationId: organizationId(),
    juniorId: juniorId(),
    skillId: uuid()
      .notNull()
      .references(() => skills.id),
    /** First day of the month. */
    month: date().notNull(),
    opportunities: integer().notNull(),
    problems: integer().notNull(),
    trend: trend().notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    unique().on(t.juniorId, t.skillId, t.month),
    check("problems_within_opportunities", sql`problems between 0 and opportunities`),
    read(
      "junior_and_manager_read",
      sql`${isOwner} or (${inOrganization} and app_manages(junior_id))`,
    ),
    write("jobs_write", system),
  ],
);

// --- Reports and transparency --------------------------------------------------------------

export const readinessReports = pgTable(
  "readiness_reports",
  {
    id: id(),
    organizationId: organizationId(),
    juniorId: juniorId(),
    managerId: uuid().references(() => users.id, { onDelete: "set null" }),
    periodStart: date().notNull(),
    periodEnd: date().notNull(),
    state: reportState().notNull().default("draft"),
    /** Skill numbers and rule-based statements. Never a score or a recommendation (D-016). */
    content: jsonb().notNull(),
    juniorComment: text(),
    createdAt: createdAt(),
    finalizedAt: at(),
  },
  (t) => [
    index().on(t.juniorId),
    write("manager_writes", sql`${inOrganization} and app_manages(junior_id)`),
    read("junior_reads_shared", sql`${isOwner} and state <> 'draft'`),
  ],
);

/** Who looked at a junior's data (M7.7). No update or delete policy: rows can't be changed. */
export const viewLog = pgTable(
  "view_log",
  {
    id: id(),
    organizationId: organizationId(),
    juniorId: juniorId(),
    viewerId: uuid().references(() => users.id, { onDelete: "set null" }),
    viewed: viewedThing().notNull(),
    reportId: uuid().references(() => readinessReports.id, { onDelete: "cascade" }),
    viewedAt: createdAt(),
  },
  (t) => [
    index().on(t.juniorId, t.viewedAt),
    read(
      "junior_and_viewer_read",
      sql`${isOwner} or (${inOrganization} and viewer_id = app_user_id())`,
    ),
    pgPolicy("viewer_adds", {
      for: "insert",
      withCheck: sql`${inOrganization} and viewer_id = app_user_id() and app_manages(junior_id)`,
    }),
  ],
);

// --- Reviewing AI drafts (M15.2, D-027) ------------------------------------------------------

/**
 * Practice, apart from real work on purpose: no table above refers to these or the other way
 * round, and not even background jobs can read them. Only the junior can.
 *
 * A finished review can't be changed or deleted, except with the account. These policies
 * decide that, not the API: they apply to every query the app can make.
 */
const reviewIs = (state: SQL) =>
  sql`exists (select 1 from draft_reviews r where r.id = review_id and ${state})`;
const reviewIsOpen = reviewIs(sql`r.finished_at is null`);
const reviewIsFinished = reviewIs(sql`r.finished_at is not null`);
const draftReviewId = () =>
  uuid()
    .notNull()
    .references(() => draftReviews.id, { onDelete: "cascade" });

/** One time a junior reviews one AI draft of data/exercises. */
export const draftReviews = pgTable(
  "draft_reviews",
  {
    id: id(),
    organizationId: organizationId(),
    juniorId: juniorId(),
    /** The draft's id in data/exercises, "XE01". Drafts are files, not rows. */
    exerciseId: text().notNull(),
    type: workType().notNull(),
    /** 1 is the first time. From 2 on, the junior has seen the answers before. */
    attempt: integer().notNull(),
    /** Which text it was: marks point into it, and a draft can be edited later. */
    draftVersion: text().notNull(),
    startedAt: createdAt(),
    decision: draftDecision(),
    finishedAt: at(),
  },
  (t) => [
    unique().on(t.juniorId, t.exerciseId, t.attempt),
    uniqueIndex("one_open_draft_review")
      .on(t.juniorId, t.exerciseId)
      .where(sql`finished_at is null`),
    check("draft_review_attempt_from_1", sql`attempt >= 1`),
    check("finished_has_decision", sql`(finished_at is null) = (decision is null)`),
    read("owner_reads", isOwner),
    pgPolicy("owner_starts", {
      for: "insert",
      withCheck: sql`${isOwner} and finished_at is null`,
    }),
    pgPolicy("owner_changes_open", {
      for: "update",
      using: sql`${isOwner} and finished_at is null`,
      withCheck: isOwner,
    }),
    pgPolicy("owner_deletes_open", {
      for: "delete",
      using: sql`${isOwner} and finished_at is null`,
    }),
  ],
);

/** A place the junior marked, why, and how sure they were. */
export const draftReviewMarks = pgTable(
  "draft_review_marks",
  {
    id: id(),
    organizationId: organizationId(),
    juniorId: juniorId(),
    reviewId: draftReviewId(),
    location: text().notNull(),
    /** Empty when the junior says that something is missing there. */
    span: jsonb().$type<{ start: number; end: number } | { cells: string[] }>(),
    /** The draft's words at that place. */
    quote: text(),
    reason: text().notNull(),
    certainty: certainty().notNull(),
    /** The rules whose planted problem is at this place; none if it was fine. Null until the
     * review is finished. */
    caught: text().array(),
    createdAt: createdAt(),
  },
  (t) => [
    unique("one_mark_per_place").on(t.reviewId, t.location, t.span).nullsNotDistinct(),
    read("owner_reads", isOwner),
    write("owner_writes_open", sql`${isOwner} and ${reviewIsOpen}`),
  ],
);

/** A problem that was planted in the draft. Written when the review is finished, not before. */
export const draftReviewProblems = pgTable(
  "draft_review_problems",
  {
    id: id(),
    organizationId: organizationId(),
    juniorId: juniorId(),
    reviewId: draftReviewId(),
    /** The rule it breaks, "COMM-DIS-01". Each draft breaks a rule once at most. */
    rule: text().notNull(),
    caught: boolean().notNull(),
    /** The highest hint level shown, 0 to 3 as in `mentor_threads`. Only for missed ones. A
     * trigger lets nothing else change, and the level only go up (migration 0007). */
    level: smallint(),
  },
  (t) => [
    unique().on(t.reviewId, t.rule),
    check("only_missed_has_level", sql`caught = (level is null)`),
    check("hint_level_0_to_3", sql`level between 0 and 3`),
    read("owner_reads", isOwner),
    pgPolicy("owner_adds_open", {
      for: "insert",
      withCheck: sql`${isOwner} and ${reviewIsOpen}`,
    }),
    pgPolicy("owner_takes_hints", {
      for: "update",
      using: sql`${isOwner} and ${reviewIsFinished}`,
    }),
  ],
);

// --- Where a person's work text can be ------------------------------------------------------

/**
 * Every column that can hold words from a work item. The retention job clears them
 * (M3.8). A test fails when a new text column is in neither list.
 */
export const WORK_TEXT_COLUMNS: { table: PgTable; name: string }[] = [
  { table: workItemRevisions, name: "content" },
  { table: selfReviews, name: "marks" },
  { table: findings, name: "quote" },
  { table: mentorMessages, name: "body" },
  { table: disputes, name: "reason" },
];

export const NOT_WORK_TEXT = [
  "sessions.token",
  "sessions.ip_address",
  "sessions.user_agent",
  "accounts.account_id",
  "accounts.provider_id",
  "accounts.access_token",
  "accounts.refresh_token",
  "accounts.id_token",
  "accounts.scope",
  "accounts.password",
  "verifications.identifier",
  "verifications.value",
  "organizations.name",
  "organizations.slug",
  "users.name",
  "users.email",
  "users.image",
  "clients.code",
  "clients.name",
  "engagements.code",
  "engagement_workpapers.reference",
  "engagement_workpapers.title",
  "firm_staff.name",
  "firm_staff.initials",
  "playbook_documents.key",
  "playbook_documents.path",
  "playbook_documents.name",
  "playbook_sections.section",
  "playbook_sections.title",
  "playbook_sections.text",
  "skills.key",
  "skills.area",
  "skills.name",
  "skills.description",
  "rules.key",
  "rule_versions.content",
  "findings.location",
  "findings.span",
  "readiness_reports.content",
  "readiness_reports.junior_comment",
  // About the firm's teaching material, not about anyone's work. It goes with the account.
  "draft_reviews.exercise_id",
  "draft_reviews.draft_version",
  "draft_review_marks.location",
  "draft_review_marks.span",
  "draft_review_marks.quote",
  "draft_review_marks.reason",
  "draft_review_problems.rule",
];
