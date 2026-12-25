/** Problems the checker missed (M8.4) in jsdom, against a pretend API: reporting by the junior
 * and a manager, and the admin's queue. */
import { QueryClientProvider } from "@tanstack/react-query";
import { createMemoryHistory, RouterProvider } from "@tanstack/react-router";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Missed, Report } from "./components/missed/queries";
import { createApp } from "./router";

const BODY = "Dear Ben,\nPer C-12 there is a question.\n\nLena";
const EMAIL = {
  to: { type: "client", client: "TWB", name: "Ben Clarke" },
  ...{ subject: "Ledger", body: BODY, attachments: [] },
};
const span = { start: BODY.indexOf("C-12"), end: BODY.indexOf("C-12") + 4 };
const ruleNow = (id: string, title: string, applies_to = "email") => ({
  ...{ id, version: 1, updatedAt: "2026-12-01T10:00:00.000Z" },
  rule: { id, title, applies_to },
});
const TITLE = "No internal references";
const rules = [
  ruleNow("COMM-CONF-03", TITLE),
  ruleNow("COMM-TONE-01", "Courteous words"),
  ruleNow("WP-REF-03", "Sources exist", "workpaper"),
];
const missed = (part: Partial<Missed> = {}) =>
  ({
    ...{ id: "one", status: "open", reportedOn: "2026-12-07", note: "C-12 is one of ours" },
    ...{ rule: "COMM-CONF-03", decidedRule: null, neededRule: null },
    ...{ type: "email", location: "email.body", span, content: EMAIL },
    ...part,
  }) as Missed;
const report = (part: Partial<Report> = {}) =>
  ({
    ...{ id: "r1", status: "open", reportedOn: "2026-12-07", note: "C-12 is one of ours" },
    ...{ rule: "COMM-CONF-03", location: "email.body", span, quote: "C-12" },
    ...{ isMine: true, reporter: "Lena" },
    ...part,
  }) as Report;

let role: "junior" | "manager" | "admin";
let queues: Record<string, Missed[]>;
let reports: Report[];
let state: string;
let refusal: { status: number; error: object } | undefined;
let result: object;
let sent: { path: string; body: unknown }[];

const json = (body: unknown, status = 200) => Response.json(body, { status });
async function pretendApi(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const url = new URL(String(input).replace(/^\/api/, ""), "http://api");
  const path = url.pathname;
  if (init?.method === "PUT" || (init?.method === "POST" && !path.endsWith("/check"))) {
    const { body } = init;
    sent.push({
      path,
      body: body instanceof FormData ? Object.fromEntries(body) : JSON.parse(String(body)),
    });
    if (refusal) {
      // Too late means that somebody else took it out of the queue.
      if (JSON.stringify(refusal).includes("already_decided")) queues.open = [];
      return json({ error: refusal.error }, refusal.status);
    }
    if (role === "admin") queues.open = [];
    else reports = [report({ note: "New one" }), ...reports];
    return json(result);
  }
  if (path === "/me") {
    const user = { id: "me", name: "Me", email: "me@firm.test" };
    return json({ user, organization: { id: "firm", name: "Firm" }, role, textGoesTo: [] });
  }
  if (path === "/playbook") return json({ documents: [], skills: [], rules });
  if (path === "/engagements") return json({ engagements: [] });
  if (path === "/admin/missed-problems") {
    return json({ items: queues[url.searchParams.get("status") ?? "open"] ?? [], next: null });
  }
  if (path === "/work-items/mail") {
    return json({
      ...{ id: "mail", type: "email", engagement: "TWB-FY26", state, content: EMAIL },
      ...{ revision: 2, aiAssisted: false, submittedAt: null, closedAt: null },
      updatedAt: "2026-12-07T10:00:00.000Z",
    });
  }
  if (path === "/work-items/mail/check") {
    return json({
      ...{ id: "check", status: "done", revision: 2, trigger: "check", findings: [], threads: [] },
      ...{ pending: 0, skipped: [], checkedAt: "2026-12-07T10:00:00.000Z" },
      lessHelp: [],
    });
  }
  if (path === "/work-items/mail/missed-problems") return json({ reports });
  if (path === "/me/views") return json({ views: [], next: null });
  if (path === "/me/shared-examples") {
    const one = { id: "e1", workItemId: "mail", type: "email", title: "Ledger", note: "" };
    const examples = [{ ...one, reports: 2, sharedAt: "2026-12-04T10:00:00.000Z" }];
    return json({ examples });
  }
  if (path === "/team/juniors/lena" || path === "/me/manager-view") {
    const example = { id: "e1", type: "email", title: "Ledger", content: EMAIL, note: "" };
    return json({
      ...{ junior: { id: "lena", name: "Lena Fischer" }, month: "2026-11", months: ["2026-11"] },
      ...{ skills: [], sharedExamples: [example], questions: [] },
    });
  }
  return json({ error: { code: "internal_error" } }, 500);
}

function open(who: typeof role, path: string) {
  role = who;
  const { router, queryClient } = createApp(createMemoryHistory({ initialEntries: [path] }));
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
}
const dialog = async () => within(await screen.findByRole("dialog"));
/** What a person does with the mouse or Shift and the arrow keys. */
function select(box: HTMLElement, start: number, end: number) {
  (box as HTMLTextAreaElement).setSelectionRange(start, end);
  fireEvent.select(box);
}

beforeEach(() => {
  queues = { open: [missed()] };
  reports = [];
  state = "checked";
  refusal = undefined;
  result = { reported: true };
  sent = [];
  vi.stubGlobal("fetch", vi.fn(pretendApi));
  vi.stubGlobal("scrollTo", vi.fn());
});
afterEach(() => vi.unstubAllGlobals());

describe("the junior's page", () => {
  const openForm = async () => {
    open("junior", "/work/mail");
    await userEvent.click(await screen.findByRole("button", { name: "Report a missed problem" }));
    return dialog();
  };

  it("sends the selected words, the rule and a note", async () => {
    const form = await openForm();
    expect(form.getByText(/Your manager doesn't see it/)).toBeVisible();
    const submit = form.getByRole("button", { name: "Send to an admin" });
    await userEvent.type(form.getByLabelText("What is wrong?"), "One of ours");
    expect(submit).toBeDisabled();
    const box = form.getByLabelText("Select the words");
    select(box, span.start, span.end);
    // A click somewhere in the box doesn't lose them.
    select(box, 3, 3);
    expect(form.getByRole("status")).toHaveTextContent("Selected: “C-12”");
    // It isn't a place to write in.
    await userEvent.type(box, "x");
    expect(box).toHaveValue(BODY);
    // Only rules for emails.
    await form.findByRole("option", { name: TITLE });
    expect(form.queryByRole("option", { name: "Sources exist" })).toBeNull();
    await userEvent.selectOptions(form.getByLabelText("Which rule does it break?"), TITLE);
    await userEvent.click(submit);
    await waitFor(() => expect(screen.getByText("Sent. An admin will look at it.")).toHaveFocus());
    const place = { field: "body", ...span };
    const body = { rule: "COMM-CONF-03", place, note: "One of ours", revision: 2 };
    expect(sent).toEqual([{ path: "/work-items/mail/missed-problems", body }]);
    expect(screen.getByText("“New one”")).toBeVisible();
  });

  it("can say that something is missing, without a rule", async () => {
    const form = await openForm();
    await userEvent.selectOptions(form.getByLabelText("Where is it?"), "Something is missing");
    await userEvent.type(form.getByLabelText("What is wrong?"), "No greeting");
    await userEvent.click(form.getByRole("button", { name: "Send to an admin" }));
    await screen.findByText("Sent. An admin will look at it.");
    expect(sent[0]?.body).toEqual({ rule: null, place: null, note: "No greeting", revision: 2 });
  });

  it("shows every report, a manager's too, and what became of it", async () => {
    reports = [
      report({ isMine: false, reporter: "Tom Reed" }),
      report({ id: "r2", status: "accepted" }),
      report({ id: "r3", status: "expired", note: null, quote: null, rule: null }),
    ];
    open("junior", "/work/mail");
    const items = within(
      await screen.findByRole("region", { name: "Did Groundwork miss something?" }),
    );
    const texts = (await items.findAllByRole("listitem")).map((one) => one.textContent);
    expect(texts[0]).toContain("Tom Reed, your manager then, on 7 December 2026With an admin");
    expect(texts[0]).toContain("Place: “C-12”");
    expect(texts[0]).toContain("“C-12 is one of ours”");
    expect(texts[1]).toContain("Accepted: the check missed it");
    expect(texts[2]).toContain("The note was deleted together with the text");
  });

  it("offers nothing for a text that was changed since the check", async () => {
    state = "draft";
    open("junior", "/work/mail");
    await screen.findByText("You can do this when this text has been checked completely.");
    expect(screen.queryByRole("button", { name: "Report a missed problem" })).toBeNull();
  });

  it("counts the reports in the list of what is shared", async () => {
    open("junior", "/manager-view");
    expect(await screen.findByText("2 reports about missed problems")).toBeVisible();
  });
});

describe("a manager's page", () => {
  it("reports about shared work, and says that the junior reads it", async () => {
    open("manager", "/team/lena");
    const button = { name: "Report a missed problem in “Ledger”" };
    await userEvent.click(await screen.findByRole("button", button));
    const form = await dialog();
    expect(form.getByText(/Lena Fischer sees it too, word for word and with your/)).toBeVisible();
    select(form.getByLabelText("Select the words"), span.start, span.end);
    await userEvent.type(form.getByLabelText("What is wrong?"), "One of ours");
    await userEvent.click(form.getByRole("button", { name: "Send to an admin" }));
    await screen.findByText("Sent. An admin will look at it.");
    const body = { rule: null, place: { field: "body", ...span }, note: "One of ours" };
    expect(sent).toEqual([{ path: "/team/shared-examples/e1/missed-problems", body }]);
  });
});

describe("the admin's queue", () => {
  const card = async (name = TITLE) => within(await screen.findByRole("article", { name }));
  const openDialog = async (name: string) => {
    open("admin", "/missed");
    await userEvent.click((await card()).getByRole("button", { name: `${name}: ${TITLE}` }));
    return dialog();
  };
  async function writeExample() {
    const form = await openDialog("Add an example");
    expect(form.getByText(/Change all names, amounts and clients/)).toBeInTheDocument();
    const type = (label: string | RegExp, text: string) =>
      userEvent.type(form.getByLabelText(label), text);
    await type("Recipient (made up)", "Mia Stone");
    await type("Sender (made up)", "Tom Reed");
    await type("Text", "We used D-14.");
    await type("Which words break the rule?", "D-14");
    await userEvent.click(form.getByRole("button", { name: "Try the checker and add it" }));
    return form;
  }

  it("shows the note and the place, and what can give a person away", async () => {
    open("admin", "/missed");
    const one = await card();
    expect(one.getByText("COMM-CONF-03 · Reported on 7 December 2026")).toBeVisible();
    expect(one.getByText("“C-12 is one of ours”", { exact: false })).toBeVisible();
    const marks = [...document.querySelectorAll("article mark")].map((mark) => mark.textContent);
    expect(marks).toEqual(["C-12"]);
    expect(screen.getByText(/a signature, initials, a name or the way it is/)).toBeVisible();
  });

  it("stores a made-up example, whose fields start empty", async () => {
    result = { id: "one", status: "example_added", ruleApplied: true };
    await writeExample();
    await screen.findByText(/The checker misses the problem in this example/);
    const example = {
      ...{ client: null, recipient: "Mia Stone", sender: "Tom Reed", subject: "" },
      ...{ body: "We used D-14.", quote: "D-14", attachments: [], auditReportSigned: false },
    };
    const body = { decision: "accepted", rule: "COMM-CONF-03", example };
    expect(sent).toEqual([{ path: "/admin/missed-problems/one", body }]);
    await screen.findByText("Nothing to decide at the moment.");
  });

  it("says when the rule wasn't used on the example", async () => {
    result = { id: "one", status: "example_added", ruleApplied: false };
    await writeExample();
    await screen.findByText(/didn't use the rule on this example at all/);
  });

  it.each([
    [409, { code: "checker_finds_it" }, "the checker finds the problem in this example already"],
    [503, { code: "checker_unavailable" }, "the checker didn't answer"],
    [422, { code: "copied_from_work", repeated: ["Ben Clarke"] }, "this repeats the work"],
  ])("keeps what was written when nothing was stored: %i", async (status, error, text) => {
    refusal = { status, error };
    const form = await writeExample();
    expect(await form.findByRole("alert")).toHaveTextContent(text);
    expect(form.getByLabelText("Text")).toHaveValue("We used D-14.");
    if ("repeated" in error) expect(form.getByText("“Ben Clarke”")).toBeInTheDocument();
  });

  it.each([
    ["Found by now", "Yes, it finds it now", { decision: "found_now", rule: "COMM-CONF-03" }],
    ["Nothing was missed", "Yes, nothing was missed", { decision: "rejected" }],
  ])("can decide %s", async (name, submit, body) => {
    const form = await openDialog(name);
    expect(form.getByText(/You can't change this later/)).toBeVisible();
    await userEvent.click(form.getByRole("button", { name: submit }));
    await waitFor(() => expect(screen.getByText(/^Decided:/)).toHaveFocus());
    expect(sent).toEqual([{ path: "/admin/missed-problems/one", body }]);
  });

  it("can note that a new rule is needed", async () => {
    const form = await openDialog("A new rule is needed");
    await userEvent.type(form.getByLabelText("What should the new rule ask?"), "Greet people.");
    await userEvent.click(form.getByRole("button", { name: "Note that a rule is needed" }));
    await screen.findByText(/^Noted: a new rule is needed/);
    expect(sent[0]?.body).toEqual({ decision: "rule_needed", neededRule: "Greet people." });
  });

  it("needs a rule when the report names none", async () => {
    queues.open = [missed({ rule: null })];
    open("admin", "/missed");
    const one = await card("No rule named");
    await userEvent.click(one.getByRole("button", { name: /^Found by now/ }));
    const choice = (await dialog()).getByLabelText("Which rule does it break?");
    expect(choice).toBeRequired();
    expect(choice).toHaveValue("");
  });

  it("says so when somebody else decided first", async () => {
    refusal = { status: 409, error: { code: "already_decided" } };
    const form = await openDialog("Nothing was missed");
    await userEvent.click(form.getByRole("button", { name: "Yes, nothing was missed" }));
    await screen.findByText(/Another admin has decided about this/);
    await screen.findByText("Nothing to decide at the moment.");
  });

  it("asks for a sheet when the report is about a workpaper", async () => {
    result = { id: "one", status: "example_added", ruleApplied: true };
    const part = { type: "workpaper", rule: "WP-REF-03", location: null, span: null };
    queues.open = [missed({ ...part, content: null } as Partial<Missed>)];
    open("admin", "/missed");
    const one = await card("Sources exist");
    await userEvent.click(one.getByRole("button", { name: /^Add an example/ }));
    const form = await dialog();
    const submit = form.getByRole("button", { name: "Try the checker and add it" });
    expect(submit).toBeDisabled();
    await userEvent.upload(
      form.getByLabelText("File (.xlsx, up to 2 MB)"),
      new File(["x"], "a.xlsx"),
    );
    await userEvent.type(form.getByLabelText(/^Which cells break the rule/), "B10");
    await userEvent.click(submit);
    await screen.findByText(/The checker misses the problem in this example/);
    expect(sent[0]).toMatchObject({
      path: "/admin/missed-problems/one/workpaper",
      body: { rule: "WP-REF-03", cells: "B10", references: "", initials: "" },
    });
  });

  it("shows decided ones, and those whose text is gone, without buttons", async () => {
    const neededRule = "Greet people.";
    queues.decided = [missed({ status: "rule_needed", rule: null, neededRule })];
    queues.expired = [missed({ status: "expired", content: null, note: null })];
    open("admin", "/missed?show=decided");
    const one = await card("No rule named");
    expect(one.getByText("New rule needed")).toBeVisible();
    expect(one.getByText("The new rule should ask: “Greet people.”")).toBeVisible();
    expect(one.queryByRole("button")).toBeNull();
    await userEvent.click(screen.getByRole("link", { name: "Never decided" }));
    await screen.findByText("The text of this work has been deleted.");
    expect((await card()).queryByRole("button")).toBeNull();
  });
});
