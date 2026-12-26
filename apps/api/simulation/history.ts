/**
 * Simulated history (M6.6): a firm of its own in which juniors with known error rates worked
 * for four to six months. Everything they do goes through the same services as in the app, on
 * a connection whose clock is set to the past (clock.ts). Only two things are written here
 * directly: that the firm's rules are scored, and the firm's own register.
 *
 * It is a separate organization because no rule of the demo firm may count before it is
 * measured (D-019). Its name and the names of its people say that it is simulated.
 */
import {
  addMonths,
  type CoachedOutcome,
  type Draft,
  lastFinishedMonth,
  type Playbook,
  type RuleHistory,
} from "@groundwork/core";
import { and, eq, inArray, like, ne, notInArray, notLike, or, sql } from "drizzle-orm";
import type { AiClient } from "../src/ai/client.js";
import type { Person } from "../src/auth/auth.js";
import { type CheckView, readNewestCheck } from "../src/checker/check-view.js";
import { runCheck } from "../src/checker/checker.js";
import { createDatabase, type Database } from "../src/db/client.js";
import { asPerson } from "../src/db/request.js";
import {
  members,
  mentorThreads,
  organizations,
  rules,
  ruleVersions,
  skillSnapshots,
  skills,
  users,
} from "../src/db/schema.js";
import { runSnapshots } from "../src/evidence/snapshots.js";
import { loadRegister, type Register } from "../src/firm/register.js";
import { sendMessage, showEverything, showFix, showLevel } from "../src/mentor/conversations.js";
import { seedPeople } from "../src/people/seed.js";
import { loadPlaybook } from "../src/playbook/playbook.js";
import {
  createEmail,
  createWorkpaper,
  readWorkItem,
  replaceWorkpaper,
  saveEmail,
  startCheck,
} from "../src/work/work-items.js";
import {
  createSimulatedDatabase,
  installClock,
  removeClock,
  type SimulatedDatabase,
} from "./clock.js";
import { STUCK, scriptedAi } from "./judge.js";
import { brokenRules, type Ending, type ItemPlan, planItems, shuffled, UNSCORED } from "./plan.js";
import { PROFILES, type Profile } from "./profiles.js";
import { randomFor } from "./random.js";
import {
  type Broken,
  engagementOf,
  PERIOD_END,
  WORKPAPER_ENGAGEMENT,
  writeEmail,
  writeWorkpaper,
} from "./work.js";

const SLUG = "simulated-history";
const DOMAIN = "simulated.example";
const ORGANIZATION = { name: "Simulated firm (not real people)", slug: SLUG };
const MANAGER = { name: "Mara Lindt (simulated)", email: `manager@${DOMAIN}` };
const ADMIN = { name: "Ada Brandt (simulated)", email: `admin@${DOMAIN}` };
export const emailOf = ({ key }: Profile) => `${key}@${DOMAIN}`;
/** Whose password is the public one. */
export const SIMULATED = {
  slug: SLUG,
  emails: [ADMIN.email, MANAGER.email, ...PROFILES.map(emailOf)],
};

export type HistoryOptions = {
  ownerUrl: string;
  /** The app role's: the juniors work with the rights they have in the app. */
  appUrl: string;
  now: Date;
  password: string;
  playbook: Playbook;
  /** The Markdown of the playbook's documents by their id. */
  standards: Record<string, string>;
  /** The demo firm's, for its clients and the index of workpapers. */
  register: Register;
  /** All of them, unless a test wants a shorter history. */
  profiles?: readonly Profile[];
};

/**
 * Creates the simulated firm, in place of an earlier one. So running it again gives the same
 * history, moved to the months that are finished now, and repairs one that was interrupted.
 */
export async function createHistory(options: HistoryOptions) {
  const { ownerUrl, appUrl, now, playbook, profiles = PROFILES } = options;
  return withOwner(ownerUrl, async (owner) => {
    await remove(owner);
    await installClock(owner);
    try {
      const organizationId = await createFirm(options);
      const ai = scriptedAi(playbook);
      const juniors = await Promise.all(
        profiles.map(async (profile) => {
          const id = await userId(owner, emailOf(profile));
          const person: Person = {
            user: { id, name: profile.name, email: emailOf(profile) },
            organization: { id: organizationId, name: ORGANIZATION.name },
            role: "junior",
          };
          const items = planItems(playbook, profile);
          const work = timed(items, startOf(profile, now), profile);
          // Side by side, which is faster. No rule is about both, so neither can notice the
          // other: which question the mentor asks depends on earlier work with that rule.
          await Promise.all(
            (["email", "workpaper"] as const).map((type) =>
              withClock(appUrl, async (clock) => {
                for (const { item, start } of work) {
                  if (item.work.type !== type) continue;
                  await makeItem({ clock, ai, person, profile }, item, start);
                }
              }),
            ),
          );
          return { profile, person, items };
        }),
      );
      const app = createDatabase(appUrl, { maxConnections: 1 });
      try {
        await runSnapshots(app.db, now, undefined, organizationId);
      } finally {
        await app.close();
      }
      for (const { profile, person, items } of juniors) {
        await compareWithPlan(owner, person, items, startOf(profile, now));
      }
      return { organizationId, juniors };
    } finally {
      await removeClock(owner);
    }
  });
}

/** The month-end numbers must be what the juniors really did. If not, the services or the
 * simulation have a fault, and nobody should look at a page made of it. */
async function compareWithPlan(owner: Database, person: Person, items: ItemPlan[], start: string) {
  const rows = await owner
    .select({
      month: skillSnapshots.month,
      skill: skills.key,
      opportunities: skillSnapshots.opportunities,
      problems: skillSnapshots.problems,
    })
    .from(skillSnapshots)
    .innerJoin(skills, eq(skills.id, skillSnapshots.skillId))
    .where(eq(skillSnapshots.juniorId, person.user.id));
  if (rows.length === 0) throw new Error(`no month-end numbers for ${person.user.name}`);
  for (const { month, skill, opportunities, problems } of rows) {
    const planned = items
      .filter((item) => `${addMonths(start, item.month)}-01` === month)
      .flatMap((item) => item.opportunities)
      .filter((one) => one.skill === skill);
    const broken = planned.filter((one) => one.broken).length;
    if (planned.length !== opportunities || broken !== problems) {
      throw new Error(
        `${person.user.name}, ${skill}, ${month}: ${problems} of ${opportunities} problems were stored, ${broken} of ${planned.length} made`,
      );
    }
  }
}

/** Deletes the simulated firm with everything in it. Answers whether there was one. */
export const removeHistory = (ownerUrl: string) => withOwner(ownerUrl, remove);

// --- The firm ------------------------------------------------------------------------------

/** One at a time: a second run would delete the firm the first one is filling. */
async function withOwner<T>(url: string, run: (owner: Database) => Promise<T>): Promise<T> {
  const { db, close } = createDatabase(url, { maxConnections: 1 });
  try {
    const [lock] = await db.execute<{ free: boolean }>(
      sql`select pg_try_advisory_lock(hashtext(${SLUG})) as free`,
    );
    if (!lock?.free) throw new Error("the simulated history is already being written");
    return await run(db);
  } finally {
    await close();
  }
}

async function withClock<T>(url: string, run: (clock: SimulatedDatabase) => Promise<T>) {
  const clock = createSimulatedDatabase(url);
  try {
    return await run(clock);
  } finally {
    await clock.close();
  }
}

function remove(owner: Database): Promise<boolean> {
  return owner.transaction(async (tx) => {
    const simulated = like(users.email, `%@${DOMAIN}`);
    // Somebody else's account would lose its organization, or a simulated one be used elsewhere.
    const [stranger] = await tx
      .select({ id: users.id })
      .from(members)
      .innerJoin(users, eq(users.id, members.userId))
      .innerJoin(organizations, eq(organizations.id, members.organizationId))
      .where(
        or(
          and(eq(organizations.slug, SLUG), notLike(users.email, `%@${DOMAIN}`)),
          and(ne(organizations.slug, SLUG), simulated),
        ),
      )
      .limit(1);
    if (stranger) {
      throw new Error("the simulated firm and another one share people; nothing was deleted");
    }
    await tx.delete(users).where(simulated);
    const deleted = await tx
      .delete(organizations)
      .where(eq(organizations.slug, SLUG))
      .returning({ id: organizations.id });
    return deleted.length > 0;
  });
}

/** Everybody joins at the start of their first month. */
async function createFirm(options: HistoryOptions): Promise<string> {
  const { ownerUrl, now, password, playbook, standards, register, profiles = PROFILES } = options;
  return withClock(ownerUrl, async ({ db, setTime }) => {
    const add = (people: Parameters<typeof seedPeople>[1]["people"]) =>
      seedPeople(db, { organization: ORGANIZATION, people, password });
    const byStart = [...profiles].sort((a, b) => b.months - a.months);
    await setTime(at(startOf(byStart[0] as Profile, now), 1, 7));
    const id = await add([
      { ...ADMIN, role: "admin" },
      { ...MANAGER, role: "manager" },
    ]);
    await loadPlaybook(db, id, playbook, standards);
    // The playbook service has no way to do this yet, on purpose: a rule is scored once it
    // is measured. This firm's checker is the scripted one, which makes no mistakes.
    // The rules that nobody has measured stay unscored even so (D-030).
    const measured = db
      .select({ id: rules.id })
      .from(rules)
      .where(and(eq(rules.organizationId, id), notInArray(rules.key, [...UNSCORED])));
    await db
      .update(ruleVersions)
      .set({ scored: true })
      .where(inArray(ruleVersions.ruleId, measured));
    for (const profile of byStart) {
      await setTime(at(startOf(profile, now), 1, 8));
      const { name } = profile;
      await add([{ name, email: emailOf(profile), role: "junior", manager: MANAGER.email }]);
    }
    await loadRegister(db, id, {
      clients: register.clients,
      engagements: register.engagements
        .filter((engagement) => !engagement.audit_report_signed_on)
        .map((engagement) => ({ ...engagement, period_end: PERIOD_END })),
      staff: Object.fromEntries(profiles.map(({ initials, name }) => [initials, name])),
    });
    return id;
  });
}

async function userId(owner: Database, email: string): Promise<string> {
  const [user] = await owner.select({ id: users.id }).from(users).where(eq(users.email, email));
  if (!user) throw new Error(`no ${email}`);
  return user.id;
}

// --- Time ----------------------------------------------------------------------------------

/** The junior's first month: the last of theirs is the last finished one. */
const startOf = ({ months }: Profile, now: Date) => addMonths(lastFinishedMonth(now), 1 - months);

const at = (month: string, day: number, hour: number) =>
  new Date(Date.parse(`${month}-01T00:00:00Z`) + ((day - 1) * 24 + hour) * 60 * 60 * 1000);

/** The mornings and afternoons of the month's working days, as many as there is work. */
function timesIn(month: string, count: number, key: string): Date[] {
  const halfDays: Date[] = [];
  for (let day = 1; at(month, day, 0) < at(addMonths(month, 1), 1, 0); day++) {
    const weekday = at(month, day, 0).getUTCDay();
    if (weekday !== 0 && weekday !== 6) halfDays.push(at(month, day, 9), at(month, day, 14));
  }
  if (count > halfDays.length) throw new Error(`too much work for ${month}`);
  return shuffled(randomFor(key), halfDays)
    .slice(0, count)
    .sort((a, b) => a.getTime() - b.getTime());
}

/** How the evidence names the way a problem ended. */
const OUTCOMES: Record<Ending, CoachedOutcome> = {
  ...{ flag: "fixed_after_flag", question: "fixed_after_question", pointer: "fixed_after_pointer" },
  ...{ reveal: "revealed", shortOnTime: "short_on_time", leave: "overridden" },
};

/**
 * What the evidence about one junior's coaching must say, by rule, with the true chance of
 * each first draft (M6.8). Without a database. The minutes are about right: the first check
 * comes half an hour after the start, and everything is over before the next half day.
 */
export function plannedCoaching(profile: Profile, items: ItemPlan[], now: Date) {
  const rules = new Map<string, { rule: string } & RuleHistory<Draft & { chance: number }>>();
  for (const { item, start } of timed(items, startOf(profile, now), profile)) {
    const after = (minutes: number) => new Date(start.getTime() + minutes * 60 * 1000);
    for (const { rule, broken, rate } of item.opportunities) {
      const history = rules.get(rule) ?? { rule, coached: [], drafts: [] };
      rules.set(rule, history);
      history.drafts.push({ at: after(30), work: item.key, broken, chance: rate });
      const ending = item.endings.get(rule);
      if (ending)
        history.coached.push({ at: after(90), work: item.key, outcome: OUTCOMES[ending] });
    }
  }
  return [...rules.values()];
}

// --- The work ------------------------------------------------------------------------------

type Desk = { clock: SimulatedDatabase; ai: AiClient; person: Person; profile: Profile };

/** Says when each piece of work is started. */
const timed = (items: ItemPlan[], first: string, { key, months }: Profile) =>
  Array.from({ length: months }, (_, i) => {
    const ofMonth = items.filter(({ month }) => month === i);
    const times = timesIn(addMonths(first, i), ofMonth.length, `${key}/${i}`);
    return ofMonth.map((item, j) => ({ item, start: times[j] as Date }));
  }).flat();

/**
 * One piece of work as the app sees it: started, written, checked, talked about, improved
 * and checked again until no conversation is left that the junior wants to act on, submitted.
 */
async function makeItem({ clock, ai, person, profile }: Desk, item: ItemPlan, start: Date) {
  const { db } = clock;
  let minutes = 0;
  const later = (by: number) => {
    minutes += by;
    return clock.setTime(new Date(start.getTime() + minutes * 60 * 1000));
  };
  const content = (broken: Broken) => contentOf(item, profile, start, broken);
  const check = async (id: string, trigger: "check" | "submit") => {
    const { checkId } = await startCheck(db, person, id, trigger);
    await runCheck(db, ai, person, checkId);
    const view = await readNewestCheck(db, person, id);
    // runCheck logs what goes wrong and goes on, but a history with holes is of no use.
    if (view.status !== "done") throw new Error(`the check of ${item.key} ended ${view.status}`);
    // They always ask for everything, so what they do about a problem is what was planned.
    return view.lessHelp.length > 0 ? showEverything(db, person, id) : view;
  };

  const broken = brokenRules(item);
  await later(0);
  const id = await begin(db, person, content(broken));
  await later(25);
  await save(db, person, id, content(broken));
  await later(5);
  let view = await check(id, "check");
  for (;;) {
    const open = view.threads.filter((thread) => thread.state === "open");
    if (open.length === 0) break;
    const ruleOf = await rulesOfThreads(db, person, id);
    let fixed = 0;
    for (const { id: threadId } of open) {
      const rule = ruleOf.get(threadId) as string;
      const ending = item.endings.get(rule);
      if (!ending) throw new Error(`${item.key} got a finding for ${rule} that was not planned`);
      if (ending === "leave") continue;
      await later(3);
      await talk({ db, ai, person, later }, view, threadId, ending);
      broken.delete(rule);
      fixed++;
    }
    if (fixed === 0) break;
    await later(8);
    await save(db, person, id, content(broken));
    await later(2);
    view = await check(id, "check");
  }
  await later(4);
  await check(id, "submit");
}

type Content =
  | { type: "email"; engagement: string; content: ReturnType<typeof writeEmail> }
  | { type: "workpaper"; engagement: string; content: ReturnType<typeof writeWorkpaper> };

function contentOf(
  { work }: ItemPlan,
  { name, initials }: Profile,
  written: Date,
  broken: Broken,
): Content {
  if (work.type === "email") {
    const { type } = work;
    const engagement = engagementOf(work.client);
    return { type, engagement, content: writeEmail(work, name, written, broken) };
  }
  const { type } = work;
  const engagement = WORKPAPER_ENGAGEMENT;
  return { type, engagement, content: writeWorkpaper(work, initials, written, broken) };
}

/** An email starts with its first lines. A workpaper is uploaded once it is written. */
async function begin(db: Database, person: Person, work: Content): Promise<string> {
  if (work.type === "workpaper") return (await createWorkpaper(db, person, work)).id;
  const { engagement, content } = work;
  const body = content.body.split("\n\n").slice(0, 2).join("\n\n");
  return (await createEmail(db, person, { engagement, content: { ...content, body } })).id;
}

async function save(db: Database, person: Person, id: string, { type, content }: Content) {
  if (type === "workpaper") return replaceWorkpaper(db, person, id, content);
  const { updatedAt } = await readWorkItem(db, person, id);
  return saveEmail(db, person, id, { content, updatedAt: updatedAt.toISOString() });
}

/** The highest level the junior goes to before they see what to do. */
const LEVELS = { flag: 0, question: 1, pointer: 2, reveal: 3 } as const;

async function talk(
  {
    db,
    ai,
    person,
    later,
  }: Pick<Desk, "ai" | "person"> & {
    db: Database;
    later: (minutes: number) => Promise<void>;
  },
  view: CheckView,
  id: string,
  ending: Exclude<Ending, "leave">,
) {
  if (ending === "shortOnTime") {
    await showFix(db, person, id);
    return;
  }
  const threadIn = ({ threads }: CheckView) => threads.find((thread) => thread.id === id);
  let thread = threadIn(view);
  while (thread && thread.level < LEVELS[ending] && thread.nextLevel) {
    // The first time they ask for a hint. When a question didn't help, they say so.
    const next =
      thread.level === 1
        ? await sendMessage(db, ai, person, id, STUCK)
        : await showLevel(db, person, id, thread.nextLevel);
    await later(2);
    thread = threadIn(next);
  }
}

/** The app doesn't tell a junior which rule it is. The simulation has to know what to fix. */
async function rulesOfThreads(db: Database, person: Person, workItemId: string) {
  const rows = await asPerson(db, person, (tx) =>
    tx
      .select({ id: mentorThreads.id, rule: rules.key })
      .from(mentorThreads)
      .innerJoin(rules, eq(rules.id, mentorThreads.ruleId))
      .where(eq(mentorThreads.workItemId, workItemId)),
  );
  return new Map(rows.map(({ id, rule }) => [id, rule]));
}
