/**
 * The playbook in the database (M3.3). A rule is never changed or deleted: an edit adds a
 * version, and findings keep the version they were made with (docs/design/playbook.md).
 */
import { isDeepStrictEqual } from "node:util";
import { type Playbook, PlaybookError, parseRule, type Rule } from "@groundwork/core";
import { and, asc, desc, eq, sql } from "drizzle-orm";
import type { Person } from "../auth/auth.js";
import type { Database } from "../db/client.js";
import { asPerson, type Transaction } from "../db/request.js";
import { playbookDocuments, playbookSections, rules, ruleVersions, skills } from "../db/schema.js";
import { AppError } from "../errors.js";
import { whyItMatters } from "../mentor/hints.js";
import { readStandard } from "../mentor/section.js";

/** Whether a rule is on lives on the rule itself, so switching it isn't a new version. */
const contentOf = (rule: Rule): Rule => ({ ...rule, enabled: true });

/** The parts that decide what counts as a mistake. Changing one means measuring again. */
export const whatIsChecked = ({
  title: _t,
  severity: _s,
  source: _o,
  questions: _q,
  ...rest
}: Rule) => rest;

/** The newest version of every rule, or of one. */
export async function latestVersions(tx: Transaction, organizationId: string, key?: string) {
  return tx
    .selectDistinctOn([rules.key], {
      ruleId: rules.id,
      versionId: ruleVersions.id,
      id: rules.key,
      enabled: rules.enabled,
      version: ruleVersions.version,
      scored: ruleVersions.scored,
      rule: ruleVersions.content,
    })
    .from(rules)
    .innerJoin(ruleVersions, eq(ruleVersions.ruleId, rules.id))
    .where(and(eq(rules.organizationId, organizationId), key ? eq(rules.key, key) : undefined))
    .orderBy(asc(rules.key), desc(ruleVersions.version));
}
type Latest = Awaited<ReturnType<typeof latestVersions>>[number];

/** Stores the rule as a new version if its content changed. Returns the current version. */
async function saveVersion(
  tx: Transaction,
  organizationId: string,
  rule: Rule,
  latest: Latest | undefined,
  createdBy?: string,
): Promise<number> {
  const content = contentOf(rule);
  if (latest && isDeepStrictEqual(latest.rule, content)) return latest.version;

  let ruleId = latest?.ruleId;
  if (!ruleId) {
    const [created] = await tx
      .insert(rules)
      .values({ organizationId, key: rule.id, enabled: rule.enabled })
      .returning({ id: rules.id });
    if (!created) throw new Error(`rule ${rule.id} was not created`);
    ruleId = created.id;
  }
  const [skill] = await tx
    .select({ id: skills.id })
    .from(skills)
    .where(and(eq(skills.organizationId, organizationId), eq(skills.key, rule.skill)));
  if (!skill) throw new Error(`unknown skill ${rule.skill}`);

  const version = (latest?.version ?? 0) + 1;
  const sameCheck =
    latest !== undefined && isDeepStrictEqual(whatIsChecked(latest.rule), whatIsChecked(content));
  await tx.insert(ruleVersions).values({
    organizationId,
    ruleId,
    version,
    skillId: skill.id,
    content,
    scored: sameCheck && latest.scored,
    createdBy,
  });
  return version;
}

/**
 * Loads a playbook file. Unchanged rules stay as they are, and a rule an admin switched
 * off stays off. Rules missing from the file are left alone. Needs the owner connection.
 * `standards` has the Markdown of the documents by their id. Without it a document keeps the
 * name and sections it has.
 */
export async function loadPlaybook(
  ownerDb: Database,
  organizationId: string,
  playbook: Playbook,
  standards: Record<string, string> = {},
): Promise<void> {
  await ownerDb.transaction(async (tx) => {
    for (const [key, path] of Object.entries(playbook.documents)) {
      await saveDocument(tx, organizationId, key, path, standards[key]);
    }
    await tx
      .insert(skills)
      .values(playbook.skills.map(({ id, ...skill }) => ({ organizationId, key: id, ...skill })))
      .onConflictDoUpdate({
        target: [skills.organizationId, skills.key],
        set: {
          area: sql`excluded.area`,
          name: sql`excluded.name`,
          description: sql`excluded.description`,
        },
      });
    const latest = new Map((await latestVersions(tx, organizationId)).map((r) => [r.id, r]));
    for (const rule of playbook.rules) {
      await saveVersion(tx, organizationId, rule, latest.get(rule.id));
    }
  });
}

async function saveDocument(
  tx: Transaction,
  organizationId: string,
  key: string,
  path: string,
  markdown: string | undefined,
) {
  const standard = markdown === undefined ? undefined : readStandard(key, markdown);
  const [document] = await tx
    .insert(playbookDocuments)
    .values({ organizationId, key, path, name: standard?.name ?? key })
    .onConflictDoUpdate({
      target: [playbookDocuments.organizationId, playbookDocuments.key],
      set: { path, name: standard?.name },
    })
    .returning({ id: playbookDocuments.id });
  if (!document) throw new Error(`document ${key} was not stored`);
  if (!standard) return;
  await tx.delete(playbookSections).where(eq(playbookSections.documentId, document.id));
  if (standard.sections.length === 0) return;
  await tx
    .insert(playbookSections)
    .values(
      standard.sections.map((section) => ({ organizationId, documentId: document.id, ...section })),
    );
}

/** One section of a standard, for reading at hint level 2. */
export function readStoredSection(db: Database, person: Person, key: string, section: string) {
  return asPerson(db, person, async (tx) => {
    const [found] = await tx
      .select({
        document: { id: playbookDocuments.key, name: playbookDocuments.name },
        section: playbookSections.section,
        title: playbookSections.title,
        text: playbookSections.text,
      })
      .from(playbookSections)
      .innerJoin(playbookDocuments, eq(playbookDocuments.id, playbookSections.documentId))
      .where(and(eq(playbookDocuments.key, key), eq(playbookSections.section, section)));
    if (!found) throw new AppError("section_not_found", 404);
    return found;
  });
}

/**
 * What a junior reads of a rule (D-036): what it asks for, never how it is checked, nor the
 * questions and examples, which the mentor shows step by step. Fields are picked, not
 * removed, so a new one stays out until somebody decides on it.
 */
function forJuniors({ id, title, statement, skill, severity, source, applies_to }: Rule) {
  const { document, section } = source;
  return { id, title, statement, skill, severity, source: { document, section }, applies_to };
}
type RuleForJuniors = ReturnType<typeof forJuniors>;

/** A rule as it is now. `enabled` counts here: inside of `rule` it is always true. */
type RuleNow = Pick<Latest, "id" | "enabled" | "version" | "scored"> & { rule: Rule };
type RuleNowForJuniors = Omit<RuleNow, "rule"> & { reason: string; rule: RuleForJuniors };
type Version<R> = { version: number; scored: boolean; createdAt: Date; rule: R };
type WithVersions =
  | (RuleNow & { versions: Version<Rule>[] })
  | (RuleNowForJuniors & { versions: Version<RuleForJuniors>[] });

const isJunior = (person: Person) => person.role === "junior";

const ruleNow = ({ id, enabled, version, scored, rule }: Latest): RuleNow => ({
  ...{ id, enabled, version, scored, rule },
});
const ruleNowForJuniors = (latest: Latest): RuleNowForJuniors => ({
  ...ruleNow(latest),
  reason: whyItMatters(latest.rule),
  rule: forJuniors(latest.rule),
});

export function readPlaybook(db: Database, person: Person) {
  return asPerson(db, person, async (tx) => ({
    documents: await tx
      .select({ id: playbookDocuments.key, path: playbookDocuments.path })
      .from(playbookDocuments)
      .orderBy(asc(playbookDocuments.key)),
    skills: await tx
      .select({
        id: skills.key,
        area: skills.area,
        name: skills.name,
        description: skills.description,
      })
      .from(skills)
      .orderBy(asc(skills.key)),
    rules: (await latestVersions(tx, person.organization.id)).map(
      (latest): RuleNow | RuleNowForJuniors =>
        isJunior(person) ? ruleNowForJuniors(latest) : ruleNow(latest),
    ),
  }));
}

/** One rule with every version, newest first. */
export function readRule(db: Database, person: Person, key: string) {
  return asPerson(db, person, async (tx): Promise<WithVersions> => {
    const [latest] = await latestVersions(tx, person.organization.id, key);
    if (!latest) throw new AppError("rule_not_found", 404);
    const versions = await tx
      .select({
        version: ruleVersions.version,
        scored: ruleVersions.scored,
        createdAt: ruleVersions.createdAt,
        rule: ruleVersions.content,
      })
      .from(ruleVersions)
      .where(eq(ruleVersions.ruleId, latest.ruleId))
      .orderBy(desc(ruleVersions.version));
    if (!isJunior(person)) return { ...ruleNow(latest), versions };
    return {
      ...ruleNowForJuniors(latest),
      versions: versions.map((one) => ({ ...one, rule: forJuniors(one.rule) })),
    };
  });
}

/** Checks a rule from outside against this organization's skills and documents. */
async function checkRule(tx: Transaction, raw: unknown, key?: string): Promise<Rule> {
  const documents = await tx.select().from(playbookDocuments);
  const known = await tx.select().from(skills);
  try {
    const rule = parseRule(raw, {
      documents: Object.fromEntries(documents.map((d) => [d.key, d.path])),
      skills: known.map(({ key: id, area, name, description }) => ({
        id,
        area,
        name,
        description,
      })),
    });
    if (key && rule.id !== key) throw new PlaybookError([{ path: "id", message: "is fixed" }]);
    return rule;
  } catch (error) {
    if (!(error instanceof PlaybookError)) throw error;
    const fields = [...new Set(error.issues.map((issue) => issue.path))];
    throw new AppError("invalid_input", 422, undefined, { fields });
  }
}

const isDuplicate = (error: unknown) =>
  (error as { cause?: { code?: string } }).cause?.code === "23505";

export async function addRule(db: Database, admin: Person, raw: unknown) {
  try {
    return await asPerson(db, admin, async (tx) => {
      const rule = await checkRule(tx, raw);
      const [existing] = await latestVersions(tx, admin.organization.id, rule.id);
      if (existing) throw new AppError("rule_exists", 409);
      const version = await saveVersion(tx, admin.organization.id, rule, undefined, admin.user.id);
      return { id: rule.id, version };
    });
  } catch (error) {
    if (isDuplicate(error)) throw new AppError("rule_exists", 409);
    throw error;
  }
}

/** `from` is the version the admin was looking at; a newer one means someone else edited. */
export async function editRule(
  db: Database,
  admin: Person,
  key: string,
  from: number,
  raw: unknown,
) {
  try {
    return await asPerson(db, admin, async (tx) => {
      const [latest] = await latestVersions(tx, admin.organization.id, key);
      if (!latest) throw new AppError("rule_not_found", 404);
      const rule = await checkRule(tx, raw, key);
      if (latest.version !== from) throw new AppError("rule_changed", 409);
      const version = await saveVersion(tx, admin.organization.id, rule, latest, admin.user.id);
      return { id: key, version };
    });
  } catch (error) {
    if (isDuplicate(error)) throw new AppError("rule_changed", 409);
    throw error;
  }
}

/**
 * `from` is the version the admin was looking at. Someone who switches a rule off because of
 * its false alarms must not hit a version that has just been repaired.
 */
export function switchRule(
  db: Database,
  admin: Person,
  key: string,
  enabled: boolean,
  from?: number,
) {
  return asPerson(db, admin, async (tx) => {
    if (from !== undefined) {
      const [latest] = await latestVersions(tx, admin.organization.id, key);
      if (latest && latest.version !== from) throw new AppError("rule_changed", 409);
    }
    const changed = await tx
      .update(rules)
      .set({ enabled })
      .where(and(eq(rules.organizationId, admin.organization.id), eq(rules.key, key)))
      .returning({ id: rules.key, enabled: rules.enabled });
    if (!changed[0]) throw new AppError("rule_not_found", 404);
    return changed[0];
  });
}
