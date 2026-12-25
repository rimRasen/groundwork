/**
 * Questions about a number, and who opened a page or a report, in jsdom against a pretend
 * API (M7.7). The junior asks and a manager answers; both read the same.
 */
import { QueryClientProvider } from "@tanstack/react-query";
import { createMemoryHistory, RouterProvider } from "@tanstack/react-router";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ManagerView } from "./components/manager-view/queries";
import type { Question } from "./components/questions/queries";
import type { Report } from "./components/reports/queries";
import { createApp } from "./router";

const LENA = { id: "lena", name: "Lena Fischer" };
const MAYA = { id: "maya", name: "Maya Okafor" };
const TONE = { id: "comm.tone", area: "Client communication", name: "Professional tone" };
const TICKS = { id: "wp.ticks", area: "Workpaper documentation", name: "Tick marks" };
const numbers = (skill: typeof TONE) => ({
  ...{ skill, opportunities: 20, problems: 12, rate: 0.6, range: { low: 0.39, high: 0.78 } },
  label: "needs_work" as const,
  trend: { label: "not_enough_evidence" as const, now: null, before: null },
  months: [],
});
const ASKED: Question = {
  ...{ id: "q1", skill: TONE, from: "2026-11", to: "2026-11", answer: null },
  text: "Half of these were\na client's own words.",
};
const ANSWERED: Question = { ...ASKED, answer: { text: "I see. Let us talk.", by: MAYA } };

type Who = "manager" | "junior";
let role: Who;
let questions: Question[];
let report: Report;
type Views = { views: { viewer: typeof MAYA | null; day: string }[]; next: string | null };
let views: Record<string, Views>;
let instead: Record<string, () => Response>;
let sent: { path: string; body: unknown }[];
const refuse = (status: number, code: string, details: object = {}) =>
  Response.json({ error: { code, ...details } }, { status });

async function pretendApi(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const path = String(input).replace(/^\/api/, "");
  const method = init?.method ?? "GET";
  if (method !== "GET") sent.push({ path, body: JSON.parse(String(init?.body)) });
  const other = instead[`${method} ${path}`];
  if (other) return other();
  if (path === "/me") {
    const user = { id: "me", name: role, email: "me@firm.test" };
    return Response.json({
      user,
      organization: { id: "firm", name: "Firm" },
      role,
      textGoesTo: [],
    });
  }
  if (path === "/team/juniors") return Response.json({ juniors: [LENA] });
  if (path === "/me/shared-examples") return Response.json({ examples: [] });
  if (path.startsWith("/me/views")) {
    return Response.json(views[path] ?? { views: [], next: null });
  }
  if (path === "/team/juniors/lena" || path === "/me/manager-view") {
    const view: ManagerView = {
      ...{ junior: LENA, month: "2026-11", months: ["2026-11"], sharedExamples: [], questions },
      skills: [numbers(TONE), numbers(TICKS)],
    };
    return Response.json(view);
  }
  if (path === "/reports/r1") {
    const asked = questions.map((one) => ({
      ...{ ...one, askedOn: "2026-12-04" },
      holdsUntil: one.answer ? null : new Date(Date.now() + 86_400_000).toISOString(),
    }));
    return Response.json({ ...report, questions: asked });
  }
  if (path === "/me/number-questions") {
    questions = [ASKED];
    return Response.json({ id: "q1" }, { status: 201 });
  }
  if (path === "/number-questions/q1/answer") {
    questions = [ANSWERED];
    return Response.json({ answered: true });
  }
  return refuse(404, "not_found");
}

const PAGE = { manager: "/team/lena", junior: "/manager-view" };
function open(who: Who, path = PAGE[who]) {
  role = who;
  const { router, queryClient } = createApp(createMemoryHistory({ initialEntries: [path] }));
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
}
const region = async (name: string) => within(await screen.findByRole("region", { name }));
const QUESTIONS = "Questions from Lena Fischer about these numbers";
const dialog = () => within(screen.getByRole("dialog"));
const press = async (name: string) => userEvent.click(await screen.findByRole("button", { name }));

beforeEach(() => {
  questions = [];
  views = {};
  instead = {};
  sent = [];
  report = {
    ...{ id: "r1", junior: LENA, manager: MAYA, from: "2026-10", to: "2026-11" },
    ...{ state: "commented", notes: [] as unknown as Report["notes"], questions: [] },
    skills: [{ ...numbers(TONE), hardForMany: false }],
    ...{ strengths: [], needsSupport: [], comments: [{ section: "skills", text: "Fine." }] },
    ...{ createdAt: "2026-12-02T10:00:00.000Z", sharedAt: "2026-12-03T10:00:00.000Z" },
    ...{ doneAt: "2026-12-05T10:00:00.000Z", finalizedAt: null },
  };
  vi.stubGlobal("fetch", vi.fn(pretendApi));
  vi.stubGlobal("scrollTo", vi.fn());
});
afterEach(() => vi.unstubAllGlobals());

describe("the manager and the junior", () => {
  it.each([
    ["the page", PAGE.manager, PAGE.junior, () => screen.findByRole("region", { name: /^Lena/ })],
    ["a report", "/reports/r1", "/reports/r1", () => screen.findByRole("article")],
  ])("read the same questions and answers on %s", async (_name, theirs, mine, part) => {
    questions = [ANSWERED, { ...ASKED, id: "q2", skill: TICKS }];
    const drawn = async (who: Who, path: string) => {
      open(who, path);
      await region(QUESTIONS);
      const html = (await part()).outerHTML.replace(/_r_\w+_/g, "id");
      cleanup();
      return html;
    };
    const html = await drawn("manager", theirs);
    expect(html).toContain("Let us talk.");
    expect(await drawn("junior", mine)).toBe(html);
  });

  it("read which skill and months it is about, and who answered", async () => {
    questions = [ANSWERED, { ...ASKED, id: "q2", from: "2026-09" }];
    questions.push({ ...ANSWERED, id: "q3", answer: { text: "Yes.", by: null } });
    open("junior");
    const [answered, waiting, orphan] = (await region(QUESTIONS)).getAllByRole("listitem");
    expect(answered).toHaveTextContent(/^Professional tone, November 2026Half of these/);
    expect(answered).toHaveTextContent("Answer from Maya OkaforI see. Let us talk.");
    expect(waiting).toHaveTextContent("September to November 2026");
    expect(waiting).toHaveTextContent(
      /Not answered yet\. Until a manager answers, it holds back a report about these months, for up to 10 working days/,
    );
    expect(orphan).toHaveTextContent("Answer from a manager who no longer has an account");
  });
});

describe("asking", () => {
  it("opens with one click, and says who reads it and that it stays", async () => {
    open("junior");
    await press("Question a number");
    expect(dialog().getByRole("heading")).toHaveTextContent("Question a number of November 2026");
    expect(dialog().getByText(/^All your managers can read your question/)).toBeVisible();
    expect(dialog().getByText(/^You can't change or delete a question/)).toBeVisible();
    expect(dialog().getByRole("button", { name: "Ask" })).toBeDisabled();
    await userEvent.selectOptions(dialog().getByLabelText("Skill"), "Tick marks");
    await userEvent.type(dialog().getByLabelText("Your question"), "Why?");
    await userEvent.click(dialog().getByRole("button", { name: "Ask" }));
    expect(await screen.findByText(/^Asked\. Your managers can read/)).toHaveFocus();
    expect(sent).toEqual([
      {
        path: "/me/number-questions",
        body: { month: "2026-11", skill: "wp.ticks", text: "Why?" },
      },
    ]);
    await region(QUESTIONS);
  });

  it("is within reach from above the numbers, on the page and on a report", async () => {
    open("junior");
    await press("Ask about a number");
    expect(screen.getByRole("button", { name: "Question a number" })).toHaveFocus();
    cleanup();
    open("junior", "/reports/r1");
    await press("Go to your part");
    expect(screen.getByRole("button", { name: "Question a number" })).toHaveFocus();
    expect(screen.getByText(/^You can ask about a number, add comments/)).toBeVisible();
    // Nothing of this is left to do once it is final, and none of it is the manager's.
    cleanup();
    report = { ...report, state: "final", finalizedAt: "2026-12-06T10:00:00.000Z" };
    open("junior", "/reports/r1");
    await screen.findByText(/^Final since/);
    expect(screen.queryByRole("button", { name: "Go to your part" })).toBeNull();
    cleanup();
    report = { ...report, state: "commented", finalizedAt: null };
    open("manager", "/reports/r1");
    await region("Next step");
    expect(screen.queryByRole("button", { name: "Go to your part" })).toBeNull();
  });

  it("about a report names the report, until it is final", async () => {
    open("junior", "/reports/r1");
    await press("Question a number");
    await userEvent.type(dialog().getByLabelText("Your question"), "Why?");
    await userEvent.click(dialog().getByRole("button", { name: "Ask" }));
    await screen.findByText(/^Asked\./);
    expect(sent[0]?.body).toEqual({ reportId: "r1", skill: "comm.tone", text: "Why?" });
    cleanup();
    report = { ...report, state: "final", finalizedAt: "2026-12-09T10:00:00.000Z" };
    open("junior", "/reports/r1");
    await region("Who opened this report");
    expect(screen.queryByRole("button", { name: "Question a number" })).toBeNull();
  });

  it("too late keeps the text", async () => {
    instead["POST /me/number-questions"] = () => {
      report = { ...report, state: "final", finalizedAt: "2026-12-09T10:00:00.000Z" };
      return refuse(409, "report_final");
    };
    open("junior", "/reports/r1");
    await press("Question a number");
    await userEvent.type(dialog().getByLabelText("Your question"), "Why so many?");
    await userEvent.click(dialog().getByRole("button", { name: "Ask" }));
    expect(await screen.findByText(/“Why so many\?”$/)).toHaveFocus();
    expect(screen.queryByRole("button", { name: "Question a number" })).toBeNull();
  });

  it.each([
    ["too long", () => refuse(422, "invalid_input", { fields: ["text"] }), /up to 1,000/],
    ["asked already", () => refuse(409, "already_asked"), /^You have asked about this skill/],
  ])("says when it was %s", async (_name, answer, text) => {
    instead["POST /me/number-questions"] = answer;
    open("junior");
    await press("Question a number");
    await userEvent.type(dialog().getByLabelText("Your question"), "Why?");
    await userEvent.click(dialog().getByRole("button", { name: "Ask" }));
    expect(await dialog().findByText(text)).toBeVisible();
  });
});

describe("answering", () => {
  const ANSWER = "Answer the question about Professional tone, November 2026";

  it("is the manager's, once", async () => {
    questions = [ASKED];
    open("manager");
    await press(ANSWER);
    expect(dialog().getByText(/^You can't change an answer/)).toHaveTextContent(
      "You can't change an answer afterwards. Lena Fischer can ask again.",
    );
    await userEvent.type(dialog().getByLabelText("Your answer"), "I see.");
    await userEvent.click(dialog().getByRole("button", { name: "Send the answer" }));
    expect(await screen.findByText(/^Answered\. Lena Fischer can read it/)).toHaveFocus();
    expect(sent).toEqual([{ path: "/number-questions/q1/answer", body: { text: "I see." } }]);
    expect(screen.queryByRole("button", { name: ANSWER })).toBeNull();
  });

  it("isn't offered to the junior", async () => {
    questions = [ASKED];
    open("junior");
    await region(QUESTIONS);
    expect(screen.queryByRole("button", { name: /^Answer/ })).toBeNull();
  });

  it("says when another manager was faster", async () => {
    questions = [ASKED];
    instead["PUT /number-questions/q1/answer"] = () => {
      questions = [ANSWERED];
      return refuse(409, "already_answered");
    };
    open("manager");
    await press(ANSWER);
    await userEvent.type(dialog().getByLabelText("Your answer"), "I see.");
    await userEvent.click(dialog().getByRole("button", { name: "Send the answer" }));
    expect(await screen.findByText(/^This question was answered in the meantime/)).toHaveFocus();
    expect(screen.getByText("I see. Let us talk.")).toBeVisible();
  });

  it("comes before a report can be made final", async () => {
    questions = [ASKED];
    open("manager", "/reports/r1");
    const next = await region("Next step");
    expect(next.getByText(/^Lena Fischer questions a number in these months/)).toBeVisible();
    expect(next.queryByRole("button", { name: "Make final" })).toBeNull();
    await press(ANSWER);
    await userEvent.type(dialog().getByLabelText("Your answer"), "I see.");
    await userEvent.click(dialog().getByRole("button", { name: "Send the answer" }));
    expect(await screen.findByRole("button", { name: "Make final" })).toBeVisible();
  });
});

describe("who opened it", () => {
  it("has the manager and the day, and says what isn't in the list", async () => {
    views["/me/views"] = {
      views: [
        { viewer: MAYA, day: "2026-12-04" },
        { viewer: null, day: "2026-12-03" },
      ],
      next: "2026-12-03",
    };
    views["/me/views?before=2026-12-03"] = {
      ...{ views: [{ viewer: MAYA, day: "2025-12-01" }], next: null },
    };
    open("junior");
    const seen = await region("Who opened this page");
    await userEvent.click(await seen.findByRole("button", { name: "Show earlier days" }));
    await seen.findByText("Maya Okafor, on 1 December 2025");
    expect(seen.getAllByRole("listitem").map((one) => one.textContent)).toEqual([
      "Maya Okafor, on 4 December 2026",
      "A manager who no longer has an account, on 3 December 2026",
      "Maya Okafor, on 1 December 2025",
    ]);
    expect(seen.queryByRole("button")).toBeNull();
    await userEvent.click(seen.getByText("What is in this list"));
    expect(seen.getByText(/^Not in this list: the page about the whole team/)).toBeVisible();
  });

  it("of a report is about that report", async () => {
    views["/me/views?report=r1"] = { views: [{ viewer: MAYA, day: "2026-12-04" }], next: null };
    open("junior", "/reports/r1");
    const seen = await region("Who opened this report");
    expect(await seen.findByText("Maya Okafor, on 4 December 2026")).toBeVisible();
  });

  it("may be nobody", async () => {
    open("junior");
    expect(await screen.findByText(/^No manager has opened the page about you/)).toBeVisible();
  });

  it.each([PAGE.manager, "/reports/r1"])(
    "is announced to the manager on %s, who has no list",
    async (path) => {
      open("manager", path);
      expect(await screen.findByText(/^Lena Fischer can see that you opened this/)).toBeVisible();
      expect(screen.queryByRole("region", { name: /^Who opened/ })).toBeNull();
    },
  );
});
