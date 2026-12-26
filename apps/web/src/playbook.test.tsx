/** The playbook pages in jsdom, against a pretend API: reading, editing, switching (M3.4). */
import { QueryClientProvider } from "@tanstack/react-query";
import { createMemoryHistory, RouterProvider } from "@tanstack/react-router";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Rule, RuleForJuniors } from "./components/playbook/rules";
import { createApp } from "./router";

const SUBJECT: Rule = {
  id: "COMM-STR-01",
  title: "Subject starts with the code",
  statement: "The subject starts with the engagement code.",
  skill: "comm.structure",
  severity: "minor",
  source: { document: "CCS", section: "2.1" },
  applies_to: "email",
  applies_when: { scope: "item", when: ["recipient_is_client"] },
  check: { type: "deterministic", function: "subject_matches", params: { pattern: "^X" } },
  location: "email.subject",
  examples: { good: "[X] Statements", bad: "Statements" },
  questions: ["How would the client find this email again?"],
  enabled: true,
};
const TONE: Rule = {
  ...SUBJECT,
  id: "COMM-TONE-01",
  title: "Professional and courteous",
  skill: "comm.tone",
  severity: "major",
  check: { type: "ai_judged", criterion: "The email is polite and neutral.", hints: {} },
  location: "email.body",
};
const skill = (id: string, name: string) => ({ id, name, area: "Emails", description: "Writing." });

/** What the API leaves out for a junior (D-036); its own tests hold it to that. */
const forJunior = (rule: Rule): RuleForJuniors => {
  const { applies_when: _w, check: _c, location: _l, examples: _e, questions: _q, ...rest } = rule;
  const { enabled: _, ...read } = rest;
  return read;
};
const REASON = "The code is what finds this email in three months.";

type Version = { version: number; scored: boolean; createdAt: string; rule: Rule };
type Stored = { enabled: boolean; versions: Version[] };

/** What the pretend API holds. Tests change it. */
let stored: Record<string, Stored>;
let refusal: { status: number; error: object } | undefined;
let role: "admin" | "manager" | "junior";
let edits: { version: number; rule: Rule }[];

const json = (body: unknown, status = 200) => Response.json(body, { status });
const refuse = (status: number, code: string) => json({ error: { code } }, status);
const newVersion = (id: string, rule: Rule) => {
  const { versions } = stored[id] ?? expect.fail(`no ${id}`);
  const version = versions.length + 1;
  versions.unshift({ version, scored: false, createdAt: "2026-12-04T10:00:00Z", rule });
  return version;
};
const ruleNow = (id: string) => {
  const { enabled, versions } = stored[id] ?? expect.fail(`no ${id}`);
  const [newest = expect.fail()] = versions;
  const { version, scored, rule } = newest;
  if (role === "junior") {
    return { id, enabled, version, scored, reason: REASON, rule: forJunior(rule) };
  }
  return { id, enabled, version, scored, rule };
};

async function pretendApi(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const path = String(input).replace(/^\/api/, "");
  const body = init?.body ? JSON.parse(String(init.body)) : {};
  if (path === "/me") {
    const user = { id: "ada", name: "Ada", email: "ada@firm.test" };
    return json({ user, organization: { id: "firm", name: "Firm" }, role, textGoesTo: [] });
  }
  if (path === "/auth/sign-out") return json({ success: true });
  if (path === "/playbook") {
    return json({
      documents: [{ id: "CCS", path: "ccs.md" }],
      skills: [
        skill("comm.structure", "Email structure"),
        skill("comm.tone", "Professional tone"),
        skill("wp.accuracy", "Arithmetic"),
      ],
      rules: Object.keys(stored).map(ruleNow),
    });
  }
  if (path.startsWith("/playbook/sections/")) {
    if (path !== "/playbook/sections/CCS/2.1") return refuse(404, "section_not_found");
    const document = { id: "CCS", name: "Client Standard" };
    return json({ document, section: "2.1", title: "Subject", text: "Start with the code." });
  }
  const [, id = "", last] = /\/playbook\/rules\/([^/]+)(\/enabled)?$/.exec(path) ?? [];
  const rule = stored[id];
  if (!rule) return refuse(404, "rule_not_found");
  if (!path.startsWith("/admin")) {
    const versions = rule.versions.map((one) =>
      role === "junior" ? { ...one, rule: forJunior(one.rule) } : one,
    );
    return json({ ...ruleNow(id), versions });
  }
  if (refusal) return json({ error: refusal.error }, refusal.status);
  if (last) {
    rule.enabled = body.enabled;
    return json({ id, enabled: body.enabled });
  }
  edits.push(body);
  if (body.version !== rule.versions.length) return refuse(409, "rule_changed");
  const same = JSON.stringify(body.rule) === JSON.stringify(ruleNow(id).rule);
  return json({ id, version: same ? body.version : newVersion(id, body.rule) });
}

function open(path: string) {
  const { router, queryClient } = createApp(createMemoryHistory({ initialEntries: [path] }));
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return { router, queryClient };
}
const button = (name: string | RegExp) => screen.findByRole("button", { name });
const heading = (name: string) => screen.findByRole("heading", { level: 1, name });
const field = (name: string | RegExp) => screen.getByLabelText<HTMLInputElement>(name);
async function retype(name: string | RegExp, text: string) {
  await userEvent.clear(field(name));
  // Pasted, because typing gives [ and { a meaning.
  await userEvent.click(field(name));
  await userEvent.paste(text);
}
async function edit(id = SUBJECT.id) {
  const app = open(`/playbook/${id}`);
  await userEvent.click(await button("Edit"));
  await screen.findByRole("heading", { level: 1, name: /^Edit: / });
  return app;
}

beforeEach(() => {
  const first = (rule: Rule) => ({
    enabled: true,
    versions: [{ version: 1, scored: false, createdAt: "2026-07-01T10:00:00Z", rule }],
  });
  stored = { [SUBJECT.id]: first(SUBJECT), [TONE.id]: first(TONE) };
  refusal = undefined;
  role = "admin";
  edits = [];
  vi.stubGlobal("fetch", vi.fn(pretendApi));
  vi.stubGlobal("scrollTo", vi.fn());
});
afterEach(() => vi.unstubAllGlobals());

describe("the list of rules", () => {
  it("groups the rules by skill, with severity, check type and whether they are on", async () => {
    stored[TONE.id] = { ...(stored[TONE.id] as Stored), enabled: false };
    open("/playbook");
    const cells = async (group: string) => {
      const section = within(await screen.findByRole("region", { name: group }));
      return section.getAllByRole("cell").map((cell) => cell.textContent);
    };
    expect(await cells("Email structure")).toEqual(["Minor", "Exact check", "On"]);
    expect(await cells("Professional tone")).toEqual(["Major", "AI judgment", "Off"]);
    expect(screen.getByRole("region", { name: "Arithmetic" })).toHaveTextContent(/no rules/);
    await userEvent.click(screen.getByRole("link", { name: SUBJECT.title }));
    await waitFor(async () => expect(await heading(SUBJECT.title)).toHaveFocus());
  });

  it("can be read by a manager, who can't change it and sees no counts", async () => {
    role = "manager";
    open("/playbook");
    await userEvent.click(await screen.findByRole("link", { name: "Playbook" }));
    await userEvent.click(await screen.findByRole("link", { name: SUBJECT.title }));
    await heading(SUBJECT.title);
    const details = within(screen.getByRole("region", { name: "The rule in detail" }));
    expect(details.getByText(SUBJECT.statement)).toBeVisible();
    // Whether it is on is told in words: there is nothing to switch.
    expect(screen.getByText(/^COMM-.* · On$/)).toBeVisible();
    expect(screen.queryByRole("switch")).toBeNull();
    expect(screen.queryByRole("button", { name: /Edit|Save/ })).toBeNull();
    await userEvent.click(screen.getByRole("link", { name: "Back to the playbook" }));
    await heading("Playbook");
    expect(screen.queryByRole("link", { name: "See how each rule does" })).toBeNull();
    const { router } = open("/playbook/health");
    await waitFor(() => expect(router.state.location.pathname).toBe("/team"));
  });

  it("can be read by a junior, without how a rule is checked (D-036)", async () => {
    role = "junior";
    stored[TONE.id] = { ...(stored[TONE.id] as Stored), enabled: false };
    open("/playbook");
    await userEvent.click(await screen.findByRole("link", { name: "Playbook" }));
    const group = async (name: string) => within(await screen.findByRole("region", { name }));
    const texts = (cells: HTMLElement[]) => cells.map((cell) => cell.textContent);
    const structure = await group("Email structure");
    expect(texts(structure.getAllByRole("columnheader"))).toEqual(["Rule", "Severity", "State"]);
    expect(texts(structure.getAllByRole("cell"))).toEqual(["Minor", "Checked"]);
    const tone = await group("Professional tone");
    expect(texts(tone.getAllByRole("cell"))).toEqual(["Major", "Not checked now"]);
    expect(screen.queryByRole("link", { name: "See how each rule does" })).toBeNull();
    expect(screen.queryByText(/Juniors/)).toBeNull();
  });
});

describe("the page of a rule", () => {
  it("shows what the rule says, its section and every version", async () => {
    newVersion(SUBJECT.id, { ...SUBJECT, title: "Subject has the code" });
    open(`/playbook/${SUBJECT.id}`);
    await heading("Subject has the code");
    const details = within(screen.getByRole("region", { name: "The rule in detail" }));
    for (const text of [
      SUBJECT.statement,
      SUBJECT.examples.good,
      SUBJECT.examples.bad,
      "How would the client find this email again?",
      "The email goes to a client",
      "The subject must match a pattern.",
      "^X",
    ]) {
      expect(details.getByText(text)).toBeVisible();
    }
    expect(await details.findByText("Client Standard, section 2.1")).toBeVisible();
    await userEvent.click(details.getByText("Read the section"));
    expect(details.getByText("Start with the code.")).toBeVisible();

    const versions = within(screen.getByRole("region", { name: "Versions" }));
    const [second, first] = versions.getAllByRole("listitem").filter((li) => li.matches("ol > li"));
    expect(second).toHaveTextContent(/Version 2.*Now used.*Changed: title/);
    expect(first).toHaveTextContent(/Version 1/);
    await userEvent.click(versions.getByText("Read version 1"));
    expect(versions.getByText(SUBJECT.title)).toBeVisible();
  });

  it("tells a junior what the rule asks for, why, and where it stands (D-036)", async () => {
    newVersion(SUBJECT.id, { ...SUBJECT, examples: { good: "[Y] New", bad: "New" } });
    newVersion(SUBJECT.id, { ...SUBJECT, title: "Subject has the code" });
    role = "junior";
    open(`/playbook/${SUBJECT.id}`);
    await heading("Subject has the code");
    expect(screen.getByText("COMM-STR-01 · Version 3 · Emails")).toBeVisible();
    expect(screen.getByText(/^You get coaching on this rule, but/)).toBeVisible();
    const details = within(screen.getByRole("region", { name: "The rule in detail" }));
    expect(details.getAllByRole("term").map((term) => term.textContent)).toEqual([
      ...["Requirement", "Why it matters", "Skill", "Severity", "Source"],
    ]);
    expect(details.getByText(SUBJECT.statement)).toBeVisible();
    expect(details.getByText(REASON)).toBeVisible();
    await userEvent.click(await details.findByText("Read the section"));
    expect(details.getByText("Start with the code.")).toBeVisible();
    expect(screen.getAllByText(/the mentor can go through an example with you/)).toHaveLength(1);
    expect(screen.queryByRole("button", { name: "Edit" })).toBeNull();
    expect(screen.queryByRole("switch")).toBeNull();

    // Version 2 changed only an example, and that isn't on this page.
    const versions = within(screen.getByRole("region", { name: "Versions" }));
    const [, second, first] = versions
      .getAllByRole("listitem")
      .filter((li) => li.matches("ol > li"));
    expect(second).toHaveTextContent("What the rule asks for is the same as in version 1.");
    expect(first).not.toHaveTextContent(/Changed|the same|Not scored/);
    await userEvent.click(versions.getByText("Read version 1"));
    expect(within(first as HTMLElement).getByText(SUBJECT.title)).toBeVisible();
  });

  it("tells a junior in a sentence that a rule is switched off", async () => {
    stored[SUBJECT.id] = { ...(stored[SUBJECT.id] as Stored), enabled: false };
    role = "junior";
    open(`/playbook/${SUBJECT.id}`);
    await heading(SUBJECT.title);
    expect(screen.getByText(/^This rule is switched off for now/)).toBeVisible();
    expect(screen.queryByText(/You get coaching on this rule|When this comes up/)).toBeNull();
    expect(screen.getByText(SUBJECT.statement)).toBeVisible();
  });

  it("says so when there is no such rule", async () => {
    open("/playbook/COMM-XXX-99");
    await heading("This rule isn't here");
  });

  it("switches the rule off and on without a new version", async () => {
    open(`/playbook/${SUBJECT.id}`);
    const toggle = await screen.findByRole("switch", { name: "Rule is on" });
    expect(toggle).toBeChecked();
    toggle.focus();
    await userEvent.keyboard(" ");
    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent(`${SUBJECT.title} is off.`),
    );
    expect(toggle).not.toBeChecked();
    expect(toggle).toHaveFocus();
    expect(stored[SUBJECT.id]).toMatchObject({ enabled: false, versions: [{ version: 1 }] });

    refusal = { status: 500, error: { code: "internal_error" } };
    await userEvent.click(toggle);
    expect(await screen.findByRole("alert")).toHaveTextContent("Something went wrong");
    expect(toggle).not.toBeChecked();
  });
});

describe("editing a rule", () => {
  it("saves a new version, and shows it in the history", async () => {
    await edit();
    await retype("Title", "A clearer title");
    await userEvent.selectOptions(field("Severity"), "Major");
    await userEvent.click(await button("Save as version 2"));
    await waitFor(() => expect(screen.getByText("Saved as version 2.")).toHaveFocus());
    await heading("A clearer title");
    const versions = within(screen.getByRole("region", { name: "Versions" }));
    expect(versions.getByText("Changed: title and severity")).toBeVisible();
    expect(edits).toEqual([
      { version: 1, rule: { ...SUBJECT, title: "A clearer title", severity: "major" } },
    ]);
  });

  it("says so when nothing was changed", async () => {
    await edit();
    await userEvent.click(await button("Save as version 2"));
    await screen.findByText("Nothing was changed, so this is still version 1.");
  });

  it("shows a refusal at the field it is about, and keeps the text", async () => {
    await edit();
    await retype("Pattern the subject must match", "([");
    refusal = {
      status: 422,
      error: { code: "invalid_input", fields: ["check.params.pattern", "questions.0"] },
    };
    await userEvent.click(await button("Save as version 2"));
    const pattern = field("Pattern the subject must match");
    await waitFor(() => expect(pattern).toHaveAccessibleDescription(/isn't a valid pattern/));
    expect(pattern).toHaveFocus();
    expect(pattern).toHaveValue("([");
    expect(field("First question")).toHaveAccessibleDescription(/^Write one sentence/);
    expect(screen.getByRole("alert")).toHaveTextContent("Not saved. Look at the marked fields.");

    refusal = undefined;
    await retype("Pattern the subject must match", "^Y");
    await userEvent.click(await button("Save as version 2"));
    await screen.findByText("Saved as version 2.");
  });

  it("names a refused part that the form doesn't have", async () => {
    await edit();
    refusal = { status: 422, error: { code: "invalid_input", fields: ["location"] } };
    await userEvent.click(await button("Save as version 2"));
    expect(await screen.findByRole("alert")).toHaveTextContent("isn't valid: where it points.");
  });

  it("refuses a section that the standard doesn't have, before anything is saved", async () => {
    await edit();
    await retype("Section", "9.9");
    await userEvent.click(await button("Save as version 2"));
    await waitFor(() =>
      expect(field("Section")).toHaveAccessibleDescription("This document has no such section."),
    );
    expect(edits).toEqual([]);
  });

  it("never overwrites another admin's version without asking", async () => {
    const { queryClient } = await edit();
    await retype("Title", "My title");
    newVersion(SUBJECT.id, { ...SUBJECT, title: "Their title", statement: "Their requirement." });
    // The page behind the form learns of the new version. The form must not take its number.
    await queryClient.invalidateQueries();
    await userEvent.click(await button("Save as version 2"));
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Someone else saved version 2 while you were editing");
    expect(alert).toHaveTextContent("Changed in the meantime: title and requirement.");
    expect(alert).toHaveFocus();
    expect(field("Title")).toHaveValue("My title");
    expect(stored[SUBJECT.id]?.versions).toHaveLength(2);

    await userEvent.click(await button("Replace it with mine, as version 3"));
    await screen.findByText("Saved as version 3.");
    expect(edits.map(({ version }) => version)).toEqual([1, 2]);
    expect(ruleNow(SUBJECT.id).rule).toEqual({ ...SUBJECT, title: "My title" });
  });

  it("can start again from the other admin's version", async () => {
    await edit();
    await retype("Title", "My title");
    newVersion(SUBJECT.id, { ...SUBJECT, title: "Their title" });
    await userEvent.click(await button("Save as version 2"));
    await userEvent.click(await button("Drop my text and start from version 2"));
    expect(field("Title")).toHaveValue("Their title");
    expect(field("Title")).toHaveFocus();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    await retype("Section", "2.1");
    await userEvent.click(await button("Save as version 3"));
    await screen.findByText("Nothing was changed, so this is still version 2.");
  });

  it("asks before unsaved changes are lost", async () => {
    const { router } = await edit();
    await retype("Title", "Half a title");
    await userEvent.click(screen.getByRole("link", { name: "People" }));
    const dialog = await screen.findByRole("dialog", {
      name: "Your latest changes aren't saved",
    });
    await userEvent.click(within(dialog).getByRole("button", { name: "Stay here" }));
    expect(router.state.location.pathname).toBe(`/playbook/${SUBJECT.id}`);
    expect(field("Title")).toHaveValue("Half a title");

    await userEvent.click(await button("Cancel"));
    await userEvent.click(await button("Leave without saving"));
    await heading(SUBJECT.title);
    expect(edits).toEqual([]);
  });

  it("closes at once when nothing was typed", async () => {
    await edit();
    await userEvent.click(await button("Cancel"));
    await heading(SUBJECT.title);
  });

  it("shows an AI-judged rule's own fields, and no pattern", async () => {
    await edit(TONE.id);
    await retype("What the AI judges", "The email is polite, neutral and short.");
    expect(screen.queryByLabelText(/Pattern/)).not.toBeInTheDocument();
    await userEvent.click(await button("Save as version 2"));
    await screen.findByText("Saved as version 2.");
    expect(ruleNow(TONE.id).rule).toMatchObject({
      check: { criterion: "The email is polite, neutral and short." },
    });
  });
});
