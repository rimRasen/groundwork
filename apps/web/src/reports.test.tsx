/**
 * Readiness reports in jsdom against a pretend API (M7.6). The manager and the junior read a
 * report through one component; what only one of them can do is tested apart from it.
 */
import { QueryClientProvider } from "@tanstack/react-query";
import { createMemoryHistory, RouterProvider } from "@tanstack/react-router";
import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ManagerView } from "./components/manager-view/queries";
import type { Estimate, Month } from "./components/progress/sentences";
import type { Listed, Report, Statement } from "./components/reports/queries";
import { createApp } from "./router";

const DAY = 24 * 60 * 60 * 1000;
const ago = (days: number) => new Date(Date.now() - days * DAY).toISOString();

const NOTHING = { opportunities: 0, problems: 0, rate: null, range: null };
const month = (name: string, numbers: Partial<Month> = {}): Month => ({
  ...{ month: name, ...NOTHING, ...numbers },
});
const skillOf = (id: string, area: string, name: string) => ({ id, area, name });
const [TONE, REFERENCING, TICKS, SIGNOFFS, CLARITY] = [
  skillOf("comm.tone", "Client communication", "Professional tone"),
  skillOf("wp.sources", "Workpaper documentation", "Referencing"),
  skillOf("wp.ticks", "Workpaper documentation", "Tick marks"),
  skillOf("wp.signoffs", "Workpaper documentation", "Sign-offs"),
  skillOf("comm.clarity", "Client communication", "Email structure"),
];
type ReportSkill = Report["skills"][number];
const estimate = (skill: Estimate["skill"], over: Partial<ReportSkill> = {}): ReportSkill => ({
  ...{ skill, ...NOTHING, label: "not_enough_evidence", hardForMany: false },
  trend: { label: "not_enough_evidence", now: null, before: null },
  months: [month("2025-12"), month("2026-01")],
  ...over,
});
const LOW = { opportunities: 60, problems: 3, rate: 0.05, range: { low: 0.0209, high: 0.115 } };
const HIGH = { opportunities: 40, problems: 24, rate: 0.6, range: { low: 0.4732, high: 0.7142 } };
const FELL = { opportunities: 60, problems: 18, rate: 0.3, range: { low: 0.2, high: 0.4 } };
const period = (from: string, to: string, problems: number, opportunities: number) => ({
  ...{ from, to, problems, opportunities, rate: problems / opportunities },
});
const statement = (over: Partial<Statement> & Pick<Statement, "skill">): Statement => ({
  ...{ ...LOW, label: "strong", reason: "level", change: null, hardForMany: false },
  ...over,
});
const BY_LEVEL = statement({ skill: TONE });
const BY_CHANGE = statement({
  ...{ skill: TICKS, ...FELL, label: "developing", reason: "change" },
  change: {
    label: "improving",
    before: period("2025-11", "2025-12", 16, 30),
    now: period("2026-01", "2026-01", 2, 30),
  },
});
const SUPPORT = statement({
  ...{ skill: REFERENCING, ...HIGH, label: "needs_work", hardForMany: true },
});
const HARD =
  "At least half of the juniors with enough checks find a rule in this skill hard. That can be the standard or the training, and not the person.";

type Who = "manager" | "junior";
let role: Who;
/** The API's own state. */
let report: Report;
let listed: Listed[];
let view: ManagerView;
let hasChecks: boolean;
let views: { viewer: { id: string; name: string } | null; day: string }[];
let instead: Record<string, () => Response | Promise<Response>>;
let requests: { method: string; path: string; body?: unknown }[];

const refuse = (status: number, code: string, details: object = {}) =>
  Response.json({ error: { code, ...details } }, { status });
const isOld = () => Date.now() - Date.parse(report.sharedAt ?? "") >= 7 * DAY;
const withNotes = (): Report => {
  const { state, comments } = report;
  const none = state !== "draft" && comments.length === 0;
  const always = [
    ...(["measured_before_groundworks_help", "other_tools_may_have_been_used"] as const),
    "people_decide" as const,
  ];
  return { ...report, notes: [...always, ...(none ? ["junior_has_not_commented" as const] : [])] };
};

async function pretendApi(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const path = String(input).replace(/^\/api/, "");
  const method = init?.method ?? "GET";
  const body = init?.body ? JSON.parse(String(init.body)) : undefined;
  requests.push({ method, path, body });
  const other = instead[`${method} ${path}`];
  if (other) return other();
  if (path === "/me") {
    const user = { id: "me", name: role, email: "me@firm.test" };
    return Response.json({ user, organization: { id: "firm", name: "Quillmont & Ashe" }, role });
  }
  if (path === "/team/juniors") {
    return Response.json({ juniors: [view.junior, { id: "tom", name: "Tom Hale" }] });
  }
  if (path === "/team/juniors/lena") return Response.json(view);
  if (path === "/team/juniors/lena/months")
    return Response.json({ months: view.months, hasChecks });
  if (path === "/team/juniors/tom/months") return Response.json({ months: [], hasChecks: false });
  if (path === "/me/views?report=r1") return Response.json({ views, next: null });
  if (path === "/reports") return Response.json({ reports: listed });
  if (path.startsWith("/reports?junior=")) {
    const id = path.split("=")[1];
    return Response.json({ reports: listed.filter(({ junior }) => junior.id === id) });
  }
  if (path === "/team/juniors/lena/reports") return Response.json({ id: "r1" }, { status: 201 });
  if (path === "/reports/r1") {
    const hidden = role === "junior" && report.state === "draft";
    return hidden ? refuse(404, "report_not_found") : Response.json(withNotes());
  }
  if (path === "/reports/r1/share") {
    if (report.state !== "draft") return refuse(409, "report_not_a_draft");
    report = { ...report, state: "shared", sharedAt: new Date().toISOString() };
    return Response.json({ state: "shared" });
  }
  if (path === "/reports/r1/comments") {
    if (report.state === "final") return refuse(409, "report_final");
    report = { ...report, comments: body.comments };
    report.state = body.comments.length > 0 ? "commented" : "shared";
    return Response.json({ state: report.state });
  }
  if (path === "/reports/r1/finalize") {
    if (report.state === "final") return refuse(409, "report_final");
    if (report.state !== "commented" && !isOld()) return refuse(409, "waiting_for_comment");
    report = { ...report, state: "final", finalizedAt: new Date().toISOString() };
    return Response.json({ state: "final" });
  }
  return refuse(404, "report_not_found");
}

function open(who: Who, path = "/reports/r1") {
  role = who;
  const { router, queryClient } = createApp(createMemoryHistory({ initialEntries: [path] }));
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return router;
}
const PERIOD = "November 2025 to January 2026";
/** What both of them read. */
const document_ = () => screen.findByRole("article", { name: `Lena Fischer, ${PERIOD}` });
const region = async (name: string) => within(await screen.findByRole("region", { name }));
const sent = (method: string) => requests.filter((one) => one.method === method);
const inState = (state: Report["state"], over: Partial<Report> = {}) => {
  report = { ...report, state, sharedAt: state === "draft" ? null : ago(1), ...over };
};
const COMMENT = { section: "needs_support" as const, text: "Only two clients.\nBoth were new." };

beforeEach(() => {
  report = {
    ...{ id: "r1", junior: { id: "lena", name: "Lena Fischer" } },
    ...{ manager: { id: "maya", name: "Maya Okafor" }, from: "2025-11", to: "2026-01" },
    ...{ state: "draft", notes: [] as unknown as Report["notes"] },
    skills: [
      estimate(CLARITY, { opportunities: 3, problems: 1 }),
      estimate(TONE, { ...LOW, label: "strong" }),
      estimate(REFERENCING, { ...HIGH, label: "needs_work", hardForMany: true }),
      estimate(SIGNOFFS),
      estimate(TICKS, {
        ...{ ...FELL, label: "developing" },
        trend: {
          label: "improving",
          before: period("2025-12", "2025-12", 15, 30),
          now: period("2026-01", "2026-01", 2, 30),
        },
      }),
    ],
    ...{ strengths: [BY_LEVEL, BY_CHANGE], needsSupport: [SUPPORT], comments: [], questions: [] },
    ...{ createdAt: "2026-02-02T10:00:00.000Z", sharedAt: null, finalizedAt: null },
  };
  listed = [];
  view = {
    junior: { id: "lena", name: "Lena Fischer" },
    ...{ month: "2026-01", months: ["2026-01", "2025-12", "2025-11"] },
    skills: [estimate(TONE, { ...LOW, label: "strong" })],
    ...{ sharedExamples: [], questions: [] },
  };
  hasChecks = true;
  views = [];
  instead = {};
  requests = [];
  vi.stubGlobal("fetch", vi.fn(pretendApi));
  vi.stubGlobal("scrollTo", vi.fn());
});
afterEach(() => vi.unstubAllGlobals());

describe("the manager and the junior", () => {
  it.each(["shared", "commented", "final"] as const)("read the same when %s", async (state) => {
    const finalizedAt = state === "final" ? ago(0) : null;
    inState(state, { comments: state === "shared" ? [] : [COMMENT], finalizedAt });
    const drawn = async (who: Who) => {
      open(who);
      const html = (await document_()).outerHTML.replace(/_r_\w+_/g, "id");
      cleanup();
      return html;
    };
    expect(await drawn("junior")).toBe(await drawn("manager"));
  });
});

describe("a report", () => {
  it("always says what its numbers can't, in normal text", async () => {
    open("manager");
    const notes = await region("Before you read the numbers");
    expect(notes.getByText(/^People make the decision/)).toBeVisible();
    expect(notes.getByText(/^The numbers come from first drafts/)).toBeVisible();
    expect(notes.getByText(/^Other tools may have been used/)).toBeVisible();
    expect(notes.queryByText(/has not commented/)).toBeNull();
    for (const line of notes.getAllByRole("listitem")) {
      expect(line.className).not.toMatch(/muted|text-xs/);
    }
  });

  it("says that nobody commented, and that this isn't agreement", async () => {
    inState("final", { finalizedAt: ago(0) });
    open("junior");
    const notes = await region("Before you read the numbers");
    expect(notes.getByText(/doesn't mean that they agree/)).toBeVisible();
  });

  it("shows for a named skill its counts, range, reason and change", async () => {
    open("manager");
    const strengths = await region("Strengths");
    const [level, change] = strengths.getAllByRole("listitem");
    expect(level).toHaveTextContent(
      "Professional tone" +
        "Strong" +
        "3 of 60 checks found a problem (5%), likely between 2% and 12%" +
        "Named here because at most 1 in 10 of at least 20 checks found a problem",
    );
    expect(change).toHaveTextContent("because the rate clearly fell");
    expect(change).toHaveTextContent(
      "16 of 30 checks found a problem in November to December 2025 (53%), and 2 of 30 in January 2026 (7%).",
    );
    const support = (await region("Needs support")).getByRole("listitem");
    expect(support).toHaveTextContent("because the whole likely range is above 30%");
  });

  it("says wherever a skill is that many juniors find a rule in it hard, and else nothing", async () => {
    open("manager");
    const said = await screen.findAllByText(HARD);
    expect(said).toHaveLength(2);
    for (const one of said) {
      expect(one.closest("li")).toHaveTextContent(/^Referencing/);
    }
  });

  it("doesn't call too little evidence good or bad", async () => {
    open("manager");
    const skills = await region("All skills in these months");
    expect(skills.getByText(/is neither good nor bad/)).toBeVisible();
    const lines = skills.getAllByRole("listitem");
    expect(lines).toHaveLength(5);
    expect(lines[0]).toHaveTextContent("3 checks, too few for a rate");
    expect(lines[0]).not.toHaveTextContent(/%|Trend/);
    expect(skills.getByText("Improving: down from 50% in December.")).toBeVisible();
  });

  it("explains an empty list", async () => {
    report = { ...report, strengths: [], needsSupport: [] };
    open("manager");
    expect((await region("Strengths")).getByText(/That isn't a criticism/)).toBeVisible();
    expect((await region("Needs support")).getByText(/That isn't a compliment/)).toBeVisible();
  });

  it("says once when no check has counted", async () => {
    const skills = [estimate(TONE), estimate(SIGNOFFS)];
    report = { ...report, skills, strengths: [], needsSupport: [] };
    open("manager");
    const all = await region("All skills in these months");
    expect(all.getByText(/so there are no numbers/)).toBeVisible();
    expect(all.getByText("Sign-offs")).toBeVisible();
    expect(screen.queryByText("Not enough evidence yet")).toBeNull();
  });

  it("has no score, no colour for good or bad and no alarm", async () => {
    open("manager");
    // `aria-invalid:border-destructive` belongs to every badge and only shows on an error.
    const always = [...(await document_()).querySelectorAll("*")]
      .flatMap((one) => (one.getAttribute("class") ?? "").split(/\s+/))
      .filter((name) => !name.includes(":"));
    expect(always.join(" ")).not.toMatch(/destructive|red-|green-|amber-|sky-/);
    expect((await document_()).textContent).not.toMatch(/overall|hire|total|on track/i);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("says until it is final that its numbers can still change", async () => {
    open("manager");
    expect(await screen.findByText(/^Not final yet, so the numbers can still/)).toBeVisible();
    cleanup();
    inState("final", { comments: [COMMENT], finalizedAt: "2026-02-20T10:00:00.000Z" });
    open("junior");
    expect(await screen.findByText(/^Final since 20 February 2026/)).toBeVisible();
    expect(screen.queryByText(/^Not final yet/)).toBeNull();
  });

  it("shows a comment as it was written, at the part it is about", async () => {
    inState("commented", { comments: [COMMENT] });
    open("manager");
    const quote = (await region("Needs support")).getByText(/Only two clients/);
    expect(quote.textContent).toBe(COMMENT.text);
    expect((await region("Strengths")).queryByText(/comment on this part/)).toBeNull();
  });

  it("names nobody when the manager's account is gone", async () => {
    report = { ...report, manager: null };
    open("manager");
    expect(await screen.findByText(/a manager who no longer has an account/)).toBeVisible();
  });

  it("says when it isn't there", async () => {
    open("junior");
    await screen.findByRole("heading", { level: 1, name: "This report isn't here" });
  });

  it("is marked on paper with its state and moment", async () => {
    const print = vi.fn();
    vi.stubGlobal("print", print);
    open("manager");
    await userEvent.click(await screen.findByRole("button", { name: "Print or save as PDF" }));
    expect(print).toHaveBeenCalled();
    expect(screen.getByText(/^Draft: not shared with Lena Fischer/)).toBeInTheDocument();
    expect(screen.getByText(/^Printed from Groundwork/)).toBeInTheDocument();
    const rules = [...document.querySelectorAll("style")].map((one) => one.textContent).join("");
    expect(rules).toMatch(/@page[^}]*@top-left[^}]*Draft/);
  });

  it("can't be broken out of by a name on the printed page", async () => {
    report = { ...report, junior: { id: "lena", name: 'A" } \\ B' } };
    open("manager");
    await screen.findByRole("button", { name: "Print or save as PDF" });
    const rules = [...document.querySelectorAll("style")].map((one) => one.textContent).join("");
    expect(rules).toContain("A\\22  } \\5c  B");
  });
});

describe("the manager's steps", () => {
  it("sharing says first who reads it and that there is no way back", async () => {
    open("manager");
    await userEvent.click(await screen.findByRole("button", { name: "Share with Lena Fischer" }));
    const dialog = within(screen.getByRole("dialog"));
    expect(dialog.getByText(/can read the whole report, exactly as you see it/)).toBeVisible();
    expect(dialog.getByText(/You can't take this back/)).toBeVisible();
    expect(dialog.getByText(/doesn't send a message/)).toBeVisible();
    expect(sent("POST")).toEqual([]);
    await userEvent.click(dialog.getByRole("button", { name: "Share with Lena Fischer" }));
    expect(await screen.findByText(/^Shared\. Lena Fischer can read/)).toHaveFocus();
    expect(screen.queryByRole("button", { name: "Make final" })).toBeNull();
  });

  it("waiting says until when and why", async () => {
    const sharedAt = ago(2);
    inState("shared", { sharedAt });
    open("manager");
    const from = new Date(Date.parse(sharedAt) + 7 * DAY);
    const day = from.toLocaleDateString("en-GB", { day: "numeric", month: "long" });
    const line = await screen.findByText(/^You can make this report final once/);
    expect(line).toHaveTextContent(day);
    expect(screen.getByText(/has 7 days after sharing/)).toBeVisible();
    expect(screen.queryByRole("button", { name: "Make final" })).toBeNull();
  });

  it("offers the step at the moment the 7 days are over", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      inState("shared", { sharedAt: new Date(Date.now() - 7 * DAY + 60_000).toISOString() });
      open("manager");
      await screen.findByText(/^You can make this report final once/);
      await act(() => vi.advanceTimersByTimeAsync(61_000));
      expect(await screen.findByRole("button", { name: "Make final" })).toBeVisible();
    } finally {
      vi.useRealTimers();
    }
  });

  it("finalizing without a comment says that the report will say so", async () => {
    inState("shared", { sharedAt: ago(8) });
    open("manager");
    await userEvent.click(await screen.findByRole("button", { name: "Make final" }));
    const dialog = within(screen.getByRole("dialog"));
    expect(dialog.getByText(/You can't undo this/)).toBeVisible();
    expect(dialog.getByText(/^Lena Fischer hasn't commented/)).toBeVisible();
    await userEvent.click(dialog.getByRole("button", { name: "Make final" }));
    expect(await screen.findByText("This report is final now.")).toHaveFocus();
    expect(screen.getByText(/^Final since/)).toBeVisible();
  });

  it("doesn't freeze a comment that the manager hasn't seen", async () => {
    inState("commented", { comments: [COMMENT] });
    open("manager");
    await userEvent.click(await screen.findByRole("button", { name: "Make final" }));
    report = { ...report, comments: [{ ...COMMENT, text: "I see this differently." }] };
    const dialog = within(screen.getByRole("dialog"));
    await userEvent.click(dialog.getByRole("button", { name: "Make final" }));
    expect(await screen.findByText(/^Nothing was made final/)).toHaveFocus();
    expect(screen.getByText("I see this differently.")).toBeVisible();
    expect(sent("POST")).toEqual([]);
  });

  it.each([
    ["share", "draft", "Share with Lena Fischer", "report_not_a_draft", /was shared already/],
    ["finalize", "commented", "Make final", "report_final", /is final already/],
    ["finalize", "commented", "Make final", "waiting_for_comment", /can't be made final yet/],
  ] as const)("%s from %s refused elsewhere: %s, %s", async (step, state, name, code, text) => {
    inState(state, { comments: state === "draft" ? [] : [COMMENT] });
    open("manager");
    await userEvent.click(await screen.findByRole("button", { name }));
    instead[`POST /reports/r1/${step}`] = () => {
      const next = { report_not_a_draft: "shared", report_final: "final" } as const;
      inState(code === "waiting_for_comment" ? "shared" : next[code], {
        ...{ comments: [], finalizedAt: ago(0) },
      });
      return refuse(409, code);
    };
    await userEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name }));
    expect(await screen.findByText(text)).toHaveFocus();
    expect(screen.queryByRole("dialog")).toBeNull();
    // The newest state.
    expect(await screen.findByText(/^(Shared with Lena Fischer on|Final since)/)).toBeVisible();
  });

  it("keeps an open question on screen when another tab was faster", async () => {
    open("manager");
    const name = "Share with Lena Fischer";
    await userEvent.click(await screen.findByRole("button", { name }));
    inState("shared");
    act(() => void window.dispatchEvent(new Event("visibilitychange")));
    await waitFor(() => expect(screen.getByText(/^Shared with Lena/)).toBeInTheDocument());
    await userEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name }));
    expect(await screen.findByText(/was shared already/)).toHaveFocus();
  });
});

describe("the junior's comments", () => {
  const box = (part: string) => screen.findByLabelText(`On “${part}”`);
  const save = () => userEvent.click(screen.getByRole("button", { name: "Save my comments" }));

  it("are for the junior only", async () => {
    inState("shared");
    open("manager");
    await document_();
    expect(screen.queryByRole("textbox")).toBeNull();
  });

  it("say first what happens with them", async () => {
    inState("shared");
    open("junior");
    const mine = await region("Your comments");
    expect(mine.getByText(/You don't have to/)).toBeVisible();
    expect(mine.getByText(/until a manager makes the report final/)).toBeVisible();
    expect(mine.getByText(/exactly as you wrote them/)).toBeVisible();
    expect(screen.queryByRole("button", { name: /final|share/i })).toBeNull();
  });

  it("are saved per part, and can be taken back", async () => {
    inState("shared");
    open("junior");
    await userEvent.type(await box("Needs support"), " Only two clients. ");
    await save();
    expect(await screen.findByText(/^Saved\. Your managers can read/)).toHaveFocus();
    expect(sent("PUT")[0]?.body).toEqual({
      comments: [{ section: "needs_support", text: "Only two clients." }],
    });
    const part = await region("Needs support");
    expect(part.getByText("Only two clients.")).toBeVisible();
    await userEvent.clear(await box("Needs support"));
    await save();
    expect(await screen.findByText(/There is no comment from you/)).toHaveFocus();
    expect(sent("PUT")[1]?.body).toEqual({ comments: [] });
  });

  it("can't be too long", async () => {
    inState("shared");
    open("junior");
    await userEvent.click(await box("Strengths"));
    await userEvent.paste("x".repeat(2003));
    expect(screen.getByText(/^This is 3 characters too long/)).toBeVisible();
    expect(await box("Strengths")).toBeInvalid();
    expect(screen.getByRole("button", { name: "Save my comments" })).toBeDisabled();
  });

  it("aren't replaced by an older tab without asking", async () => {
    inState("shared");
    open("junior");
    await userEvent.type(await box("Strengths"), "From this tab");
    inState("commented", { comments: [COMMENT] });
    await save();
    expect(await screen.findByText(/^Not saved yet/)).toHaveFocus();
    expect(sent("PUT")).toEqual([]);
    expect((await region("Needs support")).getByText(/Only two clients/)).toBeVisible();
    expect(await box("Strengths")).toHaveValue("From this tab");
    await save();
    await screen.findByText(/^Saved\. Your managers/);
    expect(sent("PUT")[0]?.body).toEqual({
      comments: [{ section: "strengths", text: "From this tab" }],
    });
  });

  it("that came too late can still be copied", async () => {
    inState("shared");
    open("junior");
    await userEvent.type(await box("Strengths"), "Too late");
    inState("final", { finalizedAt: ago(0) });
    await save();
    expect(await screen.findByText(/is final already/)).toHaveFocus();
    expect(screen.getByText("Too late")).toBeVisible();
    expect(screen.queryByRole("textbox")).toBeNull();
    expect((await document_()).textContent).not.toContain("Too late");
  });

  it("aren't lost by leaving the page", async () => {
    inState("shared");
    open("junior");
    await userEvent.type(await box("Strengths"), "Unsaved");
    await userEvent.click(screen.getByRole("link", { name: "Back to all reports" }));
    expect(await screen.findByRole("dialog")).toHaveTextContent("aren't saved");
  });
});

describe("the list", () => {
  const one = (over: Partial<Listed> = {}): Listed => ({
    ...{ id: "r1", junior: { id: "lena", name: "Lena Fischer" }, from: "2025-11", to: "2026-01" },
    ...{ state: "shared", createdAt: "2026-02-02T10:00:00.000Z", ...over },
  });

  it("tells two reports about the same months apart", async () => {
    listed = [one({ id: "r2", state: "draft", createdAt: "2026-02-09T10:00:00.000Z" }), one()];
    open("manager", "/reports");
    const [draft, shared] = await screen.findAllByRole("listitem", { name: /^Lena/ });
    expect(draft).toHaveTextContent("Made on 9 February 2026");
    expect(draft).toHaveTextContent("Draft");
    expect(shared).toHaveTextContent("Made on 2 February 2026");
    await userEvent.click(within(shared as HTMLElement).getByRole("link"));
    await document_();
  });

  it("can be of one junior, from that junior's page", async () => {
    listed = [one(), one({ id: "r3", junior: { id: "tom", name: "Tom Hale" } })];
    const router = open("manager", "/team/lena");
    await userEvent.click(
      await screen.findByRole("link", { name: "Readiness reports about Lena Fischer" }),
    );
    await screen.findByRole("region", { name: "Reports about Lena Fischer" });
    expect(await screen.findAllByRole("listitem", { name: /^Lena/ })).toHaveLength(1);
    expect(screen.queryByText(/^Tom Hale,/)).toBeNull();
    await userEvent.click(screen.getByRole("link", { name: /about all juniors/ }));
    expect(await screen.findAllByRole("listitem", { name: /^(Lena|Tom)/ })).toHaveLength(2);
    expect(router.state.location.search).toEqual({});
  });

  it("explains itself to a junior, who can't make a report", async () => {
    open("junior", "/reports");
    expect(await screen.findByText(/^No report has been shared with you/)).toBeVisible();
    expect(screen.getByText(/they may have a draft/)).toBeVisible();
    expect(screen.queryByRole("button", { name: "Make a report" })).toBeNull();
  });

  describe("making a draft", () => {
    const start = async (path = "/reports?junior=lena") => {
      const router = open("manager", path);
      await userEvent.click(await screen.findByRole("button", { name: "Make a report" }));
      const dialog = within(screen.getByRole("dialog"));
      return { router, dialog };
    };

    it("says first who sees it and that it can't be deleted", async () => {
      const { router, dialog } = await start();
      expect(await dialog.findByText(/^Only Lena Fischer's managers can see/)).toBeVisible();
      // Lena is told when her page is opened, and this isn't that (M7.7).
      expect(requests.map(({ path }) => path)).not.toContain("/team/juniors/lena");
      expect(dialog.getByText(/^A draft can't be deleted/)).toBeVisible();
      expect(dialog.getByLabelText("From")).toHaveDisplayValue("November 2025");
      expect(dialog.getByLabelText("To")).toHaveDisplayValue("January 2026");
      await userEvent.selectOptions(dialog.getByLabelText("From"), "December 2025");
      const ends = within(dialog.getByLabelText("To")).getAllByRole("option");
      expect(ends.map((end) => end.textContent)).toEqual(["January 2026", "December 2025"]);
      await userEvent.click(dialog.getByRole("button", { name: "Make the draft" }));
      await document_();
      expect(router.state.location.pathname).toBe("/reports/r1");
      expect(sent("POST")).toEqual([
        {
          ...{ method: "POST", path: "/team/juniors/lena/reports" },
          body: { from: "2025-12", to: "2026-01" },
        },
      ]);
    });

    it.each([
      ["draft", /It opens instead of a new one/],
      ["final", /You can make another one/],
    ] as const)("says that there is a %s for these months", async (state, text) => {
      listed = [one({ state })];
      const { dialog } = await start();
      expect(await dialog.findByText(text)).toBeVisible();
      await userEvent.selectOptions(dialog.getByLabelText("From"), "December 2025");
      expect(dialog.queryByText(text)).toBeNull();
    });

    it("says that a report would have no numbers", async () => {
      hasChecks = false;
      const { dialog } = await start();
      expect(await dialog.findByText(/a report would have no numbers/)).toBeVisible();
    });

    it("isn't possible without a finished month", async () => {
      const { dialog } = await start("/reports");
      await userEvent.selectOptions(await dialog.findByLabelText("Junior"), "Tom Hale");
      expect(await dialog.findByText(/^No finished month is recorded for Tom Hale/)).toBeVisible();
      expect(dialog.getByRole("button", { name: "Make the draft" })).toBeDisabled();
    });

    it("shows at the field which month was refused", async () => {
      instead["POST /team/juniors/lena/reports"] = () =>
        refuse(422, "invalid_input", { fields: ["to"] });
      const { dialog } = await start();
      await dialog.findByLabelText("To");
      await userEvent.click(dialog.getByRole("button", { name: "Make the draft" }));
      expect(await dialog.findByText(/^This month can't be chosen/)).toBeVisible();
      expect(dialog.getByLabelText("To")).toHaveFocus();
    });
  });
});
