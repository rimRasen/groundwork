/** The admin's dispute queue and rule health in jsdom, against a pretend API (M8.3). */
import { QueryClientProvider } from "@tanstack/react-query";
import { createMemoryHistory, RouterProvider } from "@tanstack/react-router";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Dispute } from "./components/disputes/queries";
import type { Health } from "./components/playbook/rules";
import { createApp } from "./router";

const BODY = "Dear Ben,\nPer C-2 and B-1 there is a question.\n\nLena";
const rule: Dispute["rule"]["rule"] = {
  id: "COMM-CONF-03",
  title: "No internal references",
  statement: "Client emails name no workpapers.",
  skill: "comm.confidentiality",
  severity: "major",
  source: { document: "CCS", section: "4.3" },
  applies_to: "email",
  applies_when: { scope: "item", when: ["recipient_is_client"] },
  check: { type: "ai_judged", criterion: "It names no workpapers.", hints: {} },
  location: "email.body",
  examples: { good: "the bank letter", bad: "C-2" },
  questions: ["What would Ben make of this?"],
  enabled: true,
};
const place = (quote: string) => {
  const start = BODY.indexOf(quote);
  const span = { start, end: start + quote.length };
  return { id: quote, kind: "problem" as const, location: "email.body", span, quote };
};
const dispute = (part: Partial<Dispute> = {}) =>
  ({
    id: "one",
    status: "open",
    disputedOn: "2026-12-07",
    reason: "Ben uses these names himself",
    rule: { id: rule.id, version: 1, newestVersion: 1, rule },
    places: [place("C-2"), place("B-1")],
    type: "email",
    content: {
      to: { type: "client", client: "TWB", name: "Ben Clarke" },
      ...{ subject: "Ledger", body: BODY, attachments: [] },
    },
    ...part,
  }) as Dispute;
const healthy = (part: Partial<Health["rules"][number]> = {}): Health["rules"][number] => ({
  ...{ id: rule.id, enabled: true, version: 3, scored: true, title: rule.title },
  ...{ opportunities: 40, findings: 20, disputes: 6, waiting: 2, upheld: 4, missed: 3 },
  ...{ falseAlarms: { rate: 0.2, range: { low: 0.092, high: 0.38 } }, hardForEveryone: true },
  ...part,
});

let queues: Record<string, Dispute[]>;
let next: string | null;
let rules: Health["rules"];
let refusal: { status: number; code: string } | undefined;
let sent: { path: string; body: unknown }[];

const json = (body: unknown, status = 200) => Response.json(body, { status });
async function pretendApi(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const url = new URL(String(input).replace(/^\/api/, ""), "http://api");
  const path = url.pathname;
  if (path === "/me") {
    const user = { id: "ada", name: "Ada", email: "ada@firm.test" };
    return json({
      user,
      organization: { id: "firm", name: "Firm" },
      role: "admin",
      textGoesTo: [],
    });
  }
  if (path === "/playbook") return json({ documents: [], skills: [], rules: [] });
  if (path === "/admin/rules/health") return json({ month: "2026-11", rules });
  if (path === "/admin/disputes") {
    if (url.searchParams.get("after"))
      return json({ items: [dispute({ id: "more" })], next: null });
    return json({ items: queues[url.searchParams.get("status") ?? "open"] ?? [], next });
  }
  if (init?.method === "PUT") {
    const body = JSON.parse(String(init.body));
    sent.push({ path, body });
    // Whatever the answer, it has left the queue.
    if (path.startsWith("/admin/disputes")) queues.open = [];
    if (refusal) return json({ error: { code: refusal.code } }, refusal.status);
    if (path.endsWith("/enabled")) rules = rules.map((one) => ({ ...one, enabled: body.enabled }));
    return json({ id: "one", status: body.decision });
  }
  throw new Error(`unexpected request: ${path}`);
}

function open(path: string) {
  const { router, queryClient } = createApp(createMemoryHistory({ initialEntries: [path] }));
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
}
const card = async () => within(await screen.findByRole("article", { name: rule.title }));
async function decide(button: string, submit: string) {
  await userEvent.click((await card()).getByRole("button", { name: button }));
  const dialog = within(await screen.findByRole("dialog"));
  expect(dialog.getByText(/You can't undo this/)).toBeVisible();
  await userEvent.click(dialog.getByRole("button", { name: submit }));
}

beforeEach(() => {
  queues = { open: [dispute()] };
  next = null;
  rules = [healthy()];
  refusal = undefined;
  sent = [];
  vi.stubGlobal("fetch", vi.fn(pretendApi));
  vi.stubGlobal("scrollTo", vi.fn());
});
afterEach(() => vi.unstubAllGlobals());

describe("the dispute queue", () => {
  it("shows the rule, the reason and the text with every place, and warns about signatures", async () => {
    open("/disputes");
    const one = await card();
    expect(one.getByText("COMM-CONF-03 · Version 1 · Disputed on 7 December 2026")).toBeVisible();
    expect(one.getByText("“Ben uses these names himself”", { exact: false })).toBeVisible();
    expect(one.getByText(/marked 2 places below\. Your decision covers all/)).toBeVisible();
    const marks = [...document.querySelectorAll("article mark")].map((mark) => mark.textContent);
    expect(marks).toEqual(["C-2", "B-1"]);
    expect(screen.getByText(/a signature or initials may show it/)).toBeVisible();
    expect(one.queryByText(/has changed since/)).toBeNull();
  });

  it("shows HTML in someone's text as text", async () => {
    const html = '<img src=x onerror="window.hacked=1"><script>window.hacked=1</script>';
    const content = { ...dispute().content, body: `${BODY}${html}` } as never;
    queues.open = [dispute({ reason: html, content })];
    open("/disputes");
    const one = await card();
    expect(one.getAllByText(html, { exact: false })).toHaveLength(2);
    expect(document.querySelectorAll("article img, article script")).toHaveLength(0);
    expect(window).not.toHaveProperty("hacked");
  });

  it("says when the rule is another one by now, and when nobody gave a reason", async () => {
    const changed = { id: rule.id, version: 1, newestVersion: 2, rule };
    queues.open = [dispute({ rule: changed, reason: null })];
    open("/disputes");
    const one = await card();
    expect(one.getByText(/You see the version this work was checked with/)).toBeVisible();
    expect(one.getByText("No reason was given.", { exact: false })).toBeVisible();
  });

  it.each([
    [
      ...["upheld", "The junior is right about: No internal references"],
      ...["Yes, the junior is right", "You agreed with the junior about"],
    ],
    [
      ...["rejected", "The rule applies here: No internal references"],
      ...["Yes, the rule applies", "applies there"],
    ],
  ])("asks once more, sends %s and says what was done", async (decision, name, submit, done) => {
    open("/disputes");
    await decide(name as string, submit as string);
    const notice = await screen.findByText(new RegExp(done as string));
    await waitFor(() => expect(notice).toHaveFocus());
    expect(sent).toEqual([{ path: "/admin/disputes/one", body: { decision } }]);
    await screen.findByText("Nothing to decide at the moment.");
  });

  it.each([
    ["already_decided", "Another admin already decided this"],
    ["dispute_expired", "can't be decided now"],
  ])("keeps saying so when it is too late: %s", async (code, text) => {
    refusal = { status: 409, code };
    open("/disputes");
    await decide("The rule applies here: No internal references", "Yes, the rule applies");
    await screen.findByText(new RegExp(text));
    await screen.findByText("Nothing to decide at the moment.");
  });

  it("keeps the dialog open when the decision wasn't stored", async () => {
    refusal = { status: 500, code: "internal_error" };
    open("/disputes");
    await decide("The rule applies here: No internal references", "Yes, the rule applies");
    const dialog = within(await screen.findByRole("dialog"));
    expect(await dialog.findByRole("alert")).toHaveTextContent("Something went wrong");
  });

  it("shows decided ones, and those whose text is gone, without buttons", async () => {
    queues.decided = [dispute({ status: "upheld" })];
    const gone = { content: null, reason: null } as Partial<Dispute>;
    queues.expired = [dispute({ status: "expired", ...gone })];
    open("/disputes?show=decided");
    expect((await card()).getByText("The junior was right")).toBeVisible();
    expect((await card()).queryByRole("button")).toBeNull();
    await userEvent.click(screen.getByRole("link", { name: "Never decided" }));
    await screen.findByText("This work's text was deleted.");
    expect(screen.getByText(/before a decision/)).toBeVisible();
    expect((await card()).queryByRole("button")).toBeNull();
    expect(screen.queryByText("No reason was given.", { exact: false })).toBeNull();
  });

  it("reads the next page on request", async () => {
    next = "one";
    open("/disputes");
    await card();
    await userEvent.click(screen.getByRole("button", { name: "Show more" }));
    await waitFor(() => expect(screen.getAllByRole("article")).toHaveLength(2));
    expect(screen.queryByRole("button", { name: "Show more" })).toBeNull();
  });
});

describe("rule health", () => {
  const row = async () => within(await screen.findByRole("row", { name: /No internal/ }));

  it("shows a rate with its counts and range", async () => {
    open("/playbook/health");
    const one = await row();
    expect(one.getAllByRole("cell").map((cell) => cell.textContent)).toEqual([
      ...["40", "20", "62 to decide", "4"],
      ...["4 of 20 (20%), likely between 9% and 38%", "3", "On"],
    ]);
    expect(one.getByText("Hard for many juniors in November 2026")).toBeVisible();
    expect(screen.getByText(/the real share can be higher/)).toBeInTheDocument();
  });

  it.each([
    [{ findings: 4, upheld: 1, falseAlarms: null }, "1 of 4, too few for a rate"],
    [{ findings: 0, upheld: 0, falseAlarms: null }, "Nothing found yet"],
    [
      { opportunities: null, findings: null, upheld: 1, falseAlarms: null },
      "Not shown for fewer than 5 juniors",
    ],
  ])("names no rate it can't know: %#", async (part, text) => {
    rules = [healthy(part)];
    open("/playbook/health");
    expect((await row()).getByText(text)).toBeVisible();
    expect(screen.queryByText(/likely between/)).toBeNull();
  });

  it("shows the rules with a reason to look at them first, and folds the others", async () => {
    const quiet = { disputes: 0, waiting: 0, upheld: 0, missed: 0, hardForEveryone: false };
    rules = [
      healthy({ ...quiet, id: "A-01", title: "Quiet rule" }),
      // Standing first would tell that somebody reported something, so a hidden count doesn't.
      healthy({ ...quiet, id: "A-02", title: "Hidden count", missed: null }),
      healthy({ ...quiet, id: "A-03", title: "Missed something", missed: 1 }),
      healthy({ ...quiet, id: "A-04", title: "Disputed once", disputes: 1 }),
      healthy({ ...quiet, id: "A-05", title: "Hard rule", hardForEveryone: true }),
    ];
    open("/playbook/health");
    const first = within(await screen.findByRole("region", { name: "Look at these first" }));
    expect(first.getAllByRole("link").map((link) => link.textContent)).toEqual([
      ...["Missed something", "Disputed once", "Hard rule"],
    ]);
    expect(screen.getByText("Hidden count")).not.toBeVisible();
    await userEvent.click(screen.getByText("2 other rules"));
    expect(screen.getByText("Quiet rule")).toBeVisible();
    expect(screen.getByText("Hidden count")).toBeVisible();
  });

  it("switches a rule off, naming the version whose numbers were seen", async () => {
    open("/playbook/health");
    const toggle = await screen.findByRole("switch", { name: "No internal references is on" });
    await userEvent.click(toggle);
    await waitFor(() => expect(toggle).not.toBeChecked());
    expect(sent).toEqual([
      {
        path: "/admin/playbook/rules/COMM-CONF-03/enabled",
        body: { enabled: false, version: 3 },
      },
    ]);
    refusal = { status: 409, code: "rule_changed" };
    await userEvent.click(toggle);
    expect(await screen.findByRole("alert")).toBeVisible();
    expect(toggle).not.toBeChecked();
  });
});
