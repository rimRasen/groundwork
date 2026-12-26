/** Reviewing an AI draft in jsdom, against a pretend API: marking with the keyboard, the form,
 * and every kind of result (M15.2). The real API takes part in e2e/exercises.spec.ts. */
import { QueryClientProvider } from "@tanstack/react-query";
import { createMemoryHistory, RouterProvider } from "@tanstack/react-router";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Exercise, Problem, Review } from "./components/exercises/exercises";
import type { Judgment } from "./components/progress/sentences";
import { createApp } from "./router";

const BODY = "Dear Ben,\n\nThe list is attached. Northgate has it too.\n\nLena";
const EMAIL: Exercise["work"] = {
  type: "email",
  content: {
    to: { type: "client", client: "TWB", name: "Ben" },
    ...{ subject: "The list", body: BODY, attachments: [] },
  },
};
const amounts = { per_client: 5, per_audit: 5, difference: 0, tick: "T" };
const SHEET: Exercise["work"] = {
  type: "workpaper",
  content: {
    header: { client: "Bakery", period_end: "", reference: "C-1", title: "Cash", objective: "" },
    signoff: { preparer: { initials: "LF", date: "" }, reviewer: { initials: "", date: "" } },
    lines: [{ row: 10, description: "Bank", source: "", ...amounts }],
    totals: { row: 11, ...amounts },
    trial_balance: { row: 12, reference: "B-1", amount: 5, tick: "T" },
    unreconciled: { row: 13, amount: 0 },
    legend: [{ row: 16, symbol: "T", meaning: "Agreed" }],
    conclusion: { row: 19, text: "It exists." },
  },
};
const spanOf = (words: string) => {
  const start = BODY.indexOf(words);
  return { start, end: start + words.length };
};
const OPEN: Review = {
  ...{ id: "review", attempt: 1, startedAt: "2026-12-24T09:00:00.000Z" },
  ...{ marks: [], result: null },
};
type Mark = Review["marks"][number];
const mark = (words: string, problems: string[] | null, part: Partial<Mark> = {}): Mark => ({
  ...{ id: `mark-${words.length}`, location: "email.body", span: spanOf(words), quote: words },
  ...{ reason: `because of ${words}`, certainty: "very_sure", problems, ...part },
});
const problem = (id: string, words: string, part: Partial<Problem> = {}): Problem => ({
  ...{ id, caught: false, places: [{ location: "email.body", span: spanOf(words) }] },
  ...{ level: 0, nextLevel: 1, section: null, solution: null },
  messages: [{ level: 0, text: "Take another look at the first paragraph." }],
  ...part,
});
const SOLUTION: Problem["solution"] = {
  rule: { id: "X", title: "No other clients", statement: "Never name another client." },
  changes: [
    { in: "body", was: "", now: "Northgate has it too.", span: spanOf("Northgate has it too.") },
  ],
  consequence: "Ben would wonder what others hear about him.",
};
const CAUGHT = { caught: true, level: null, nextLevel: null, messages: [], solution: SOLUTION };
const finished = (decision: "send" | "fix" | "reject", marks: Mark[], problems: Problem[]) => ({
  ...OPEN,
  marks,
  result: { finishedAt: "2026-12-24T09:10:00.000Z", decision, problems },
});

const NO_SHARE = { count: 0, of: 0, rate: null, range: null };
const NO_NUMBERS: Judgment = {
  ...{ drafts: 0, found: NO_SHARE, falseAlarms: NO_SHARE, tellsApart: null, spotting: null },
  certainty: { sure: NO_SHARE, lessSure: NO_SHARE, sureIsRight: null },
};
let exercise: Exercise;
let judgment: Judgment;
let requests: [string, unknown][];
let answers: Record<string, () => Response>;

async function pretendApi(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const path = String(input).replace(/^\/api/, "");
  const method = init?.method ?? "GET";
  if (path === "/me") {
    const user = { id: "lena", name: "Lena", email: "lena@firm.test" };
    const organization = { id: "firm", name: "Firm" };
    return Response.json({ user, organization, role: "junior" });
  }
  if (path === "/engagements") return Response.json({ engagements: [] });
  if (path === "/me/judgment") return Response.json(judgment);
  if (path === "/exercises") {
    const draft = { id: "X1", type: "email", title: "The list", engagement: "TWB-FY26" };
    const rest = { state: "finished", finishedAt: null };
    const sheets = ["XW07", "XW10"].map((id) => ({
      ...{ id, type: "workpaper", title: "Payables", engagement: "TWB-FY26", ...rest },
    }));
    return Response.json({ drafts: [{ ...draft, ...rest }, ...sheets] });
  }
  if (path === "/exercises/X1") return Response.json(exercise);
  if (method !== "GET") {
    requests.push([`${method} ${path}`, JSON.parse(String(init?.body ?? null))]);
  }
  const known = answers[`${method} ${path}`];
  return known?.() ?? Response.json({ error: { code: "not_found" } }, { status: 404 });
}

async function open(review: Review | null, work = EMAIL) {
  exercise = { type: "exercise", id: "X1", engagement: "TWB-FY26", work, review };
  return visit("/exercises/X1");
}
async function visit(path: string) {
  const history = createMemoryHistory({ initialEntries: [path] });
  const { router, queryClient } = createApp(history);
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  await screen.findByRole("heading", { level: 1 });
  return userEvent.setup();
}

beforeEach(() => {
  judgment = NO_NUMBERS;
  requests = [];
  answers = {};
  vi.stubGlobal("fetch", vi.fn(pretendApi));
  vi.stubGlobal("scrollTo", vi.fn());
});
afterEach(() => vi.unstubAllGlobals());

const POST = "POST /draft-reviews/review/marks";
const NORTHGATE = "Northgate has it too.";

describe("marking", () => {
  it("says first that this is an exercise by an AI that only the junior sees", async () => {
    answers["POST /exercises/X1/reviews"] = () => Response.json(OPEN, { status: 201 });
    const user = await open(null);
    expect(screen.getByText("Exercise · written by AI")).toBeInTheDocument();
    expect(screen.getByText(/^Only you can see what you do here/)).toBeInTheDocument();
    expect(screen.queryByText(/Northgate/)).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Start reviewing" }));
    expect(await screen.findByRole("button", { name: NORTHGATE })).toBeVisible();
    expect(screen.getByRole("heading", { name: "Your marks" })).toHaveFocus();
  });

  it("works with the keyboard alone, and gives the focus back", async () => {
    const saved = mark(NORTHGATE, null, { reason: "Another client" });
    answers[POST] = () => Response.json({ ...OPEN, marks: [saved] }, { status: 201 });
    const user = await open(OPEN);
    // One stop for the subject, one for the whole message.
    screen.getByRole("button", { name: "The list" }).focus();
    await user.tab();
    expect(screen.getByRole("button", { name: "Dear Ben," })).toHaveFocus();
    await user.keyboard("{ArrowDown}{ArrowRight}{End}{ArrowUp}");
    expect(screen.getByRole("button", { name: NORTHGATE })).toHaveFocus();
    await user.keyboard("{Enter}");
    const form = await screen.findByRole("dialog", { name: "What is wrong here?" });
    expect(form).toHaveAccessibleDescription(`“${NORTHGATE}”`);
    await user.type(within(form).getByLabelText("Why, in a few words"), "Another client");
    await user.click(within(form).getByLabelText("Fairly sure"));
    await user.keyboard("{Enter}");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    const place = { location: "email.body", span: spanOf(NORTHGATE) };
    const sent = { place, reason: "Another client", certainty: "fairly_sure" };
    expect(requests).toEqual([[POST, sent]]);
    const marked = screen.getByRole("button", { name: /^Northgate has it too\.\s*\(marked, 1\)$/ });
    await waitFor(() => expect(marked).toHaveFocus());
    expect(screen.getByRole("status")).toHaveTextContent(`Marked: “${NORTHGATE}”`);
  });

  it("asks for a reason and how sure before it sends anything", async () => {
    const user = await open(OPEN);
    await user.click(screen.getByRole("button", { name: "Dear Ben," }));
    await user.click(await screen.findByRole("button", { name: "Save" }));
    expect(screen.getByLabelText("Why, in a few words")).toHaveFocus();
    expect(screen.getByText("Write a few words, up to 500 characters.")).toBeVisible();
    expect(screen.getByText("Choose how sure you are.")).toBeVisible();
    expect(requests).toEqual([]);
  });

  it("has a way to say that something is missing", async () => {
    const missing = { location: "email.footer", span: null, quote: null };
    answers[POST] = () => Response.json({ ...OPEN, marks: [mark("Lena", null, missing)] });
    const user = await open(OPEN);
    await user.click(screen.getByRole("button", { name: "Something is missing" }));
    const form = within(await screen.findByRole("dialog", { name: "What is missing?" }));
    const where = form.getByLabelText("Where is it missing?");
    expect(within(where).getAllByRole("option")).toHaveLength(3);
    await user.selectOptions(where, "The end of the message");
    await user.type(form.getByLabelText("Why, in a few words"), "No phone");
    await user.click(form.getByLabelText("Very sure"));
    await user.click(form.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    const place = { location: "email.footer", span: null };
    expect(requests).toEqual([[POST, { place, reason: "No phone", certainty: "very_sure" }]]);
    expect(screen.getByText("The end of the message")).toBeInTheDocument();
  });

  it("changes and removes a mark, from its place or from the list", async () => {
    const one = mark("Dear Ben,", null);
    const path = `DELETE /draft-reviews/review/marks/${one.id}`;
    answers[path] = () => Response.json(OPEN);
    const user = await open({ ...OPEN, marks: [one] });
    await user.click(screen.getByRole("button", { name: /^Dear Ben,/ }));
    expect(await screen.findByLabelText("Why, in a few words")).toHaveValue(one.reason);
    expect(screen.getByLabelText("Very sure")).toBeChecked();
    await user.keyboard("{Escape}");
    await user.click(screen.getByRole("button", { name: "Change mark 1" }));
    await user.click(await screen.findByRole("button", { name: "Remove this mark" }));
    expect(await screen.findByText(/^Nothing marked so far/)).toBeInTheDocument();
    expect(requests).toEqual([[path, null]]);
    const heading = screen.getByRole("heading", { name: "Your marks" });
    await waitFor(() => expect(heading).toHaveFocus());
  });

  it("keeps the form open when saving fails", async () => {
    answers[POST] = () => Response.json({ error: { code: "review_finished" } }, { status: 409 });
    const user = await open(OPEN);
    await user.click(screen.getByRole("button", { name: "Dear Ben," }));
    await user.type(await screen.findByLabelText("Why, in a few words"), "Hm");
    await user.click(screen.getByLabelText("Not sure"));
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/finished somewhere else/);
    expect(screen.getByLabelText("Why, in a few words")).toHaveValue("Hm");
  });

  it("moves through the cells of a sheet, empty ones too, but not its headings", async () => {
    const user = await open(OPEN, SHEET);
    const grid = screen.getByRole("grid", { name: "The workpaper, cell by cell" });
    const cell = (name: string) => grid.querySelector<HTMLElement>(`[data-cell="${name}"]`);
    expect(grid.querySelectorAll("[tabindex='0']")).toHaveLength(1);
    cell("A1")?.focus();
    await user.keyboard("{ArrowDown>7/}{ArrowRight}");
    expect(cell("B10")).toHaveFocus();
    expect(cell("A9")).not.toHaveAttribute("tabindex");
    await user.keyboard(" ");
    expect(await screen.findByRole("dialog")).toHaveAccessibleDescription("Cell B10");
  });

  it("doesn't finish without a decision", async () => {
    const user = await open(OPEN);
    await user.click(screen.getByRole("button", { name: "Finish the review" }));
    expect(screen.getByText("Choose one of the three first.")).toBeVisible();
    expect(requests).toEqual([]);
  });
});

describe("the result", () => {
  it("calls marking nothing in a fine draft a good result", async () => {
    await open(finished("send", [], []));
    expect(screen.getByText("Nothing was wrong with this draft.")).toBeInTheDocument();
    expect(screen.getByText(/^You marked nothing, and that is a good result/)).toBeInTheDocument();
    expect(screen.getByText(/^You would have sent it. That was right/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Dear Ben," })).not.toBeInTheDocument();
  });

  it("puts the reason beside the problem, and says that only places are compared", async () => {
    const marks = [mark(NORTHGATE, ["p"]), mark("Dear Ben,", [])];
    await open(finished("fix", marks, [problem("p", NORTHGATE, CAUGHT)]));
    const found = within(screen.getByRole("region", { name: "What you found" }));
    expect(found.getByText(/compares only the places, not your reasons/)).toBeInTheDocument();
    expect(found.getByText(/because of Northgate/)).toBeInTheDocument();
    expect(found.getByText("The problem: No other clients")).toBeInTheDocument();
    expect(found.getByText("Read the rule")).toHaveAttribute("href", "/playbook/X");
    expect(found.getByText("Ben would wonder what others hear about him.")).toBeInTheDocument();
    const fine = screen.getByRole("region", { name: "Marked, but no problem planted" });
    expect(fine).toHaveTextContent("because of Dear Ben,");
    expect(screen.getByText(/^You would have fixed it. That was right: /)).toBeInTheDocument();
  });

  it("coaches a missed problem one step at a time", async () => {
    const path = "PUT /draft-reviews/review/problems/p/level";
    const before = problem("p", NORTHGATE);
    const messages = [...before.messages, { level: 1 as const, text: "Who else reads this?" }];
    answers[path] = () =>
      Response.json(finished("send", [], [{ ...before, level: 1, nextLevel: 2, messages }]));
    const user = await open(finished("send", [], [before]));
    expect(screen.getByText("You would have sent it, with 1 problem still in it.")).toBeVisible();
    const missed = within(screen.getByRole("region", { name: "What you missed" }));
    expect(missed.getByText("Take another look at the first paragraph.")).toBeInTheDocument();
    await user.click(missed.getByRole("button", { name: "Go to this place" }));
    expect(document.activeElement).toHaveTextContent(NORTHGATE);
    await user.click(missed.getByRole("button", { name: "Give me a hint" }));
    expect(await missed.findByText("Who else reads this?")).toBeInTheDocument();
    expect(requests).toEqual([[path, { level: 1 }]]);
    await waitFor(() => expect(document.activeElement).toHaveTextContent("Who else reads this?"));
  });

  it("moves the focus to the new hint also when the page draws it late", async () => {
    // A slow computer: the next frame comes before the new hint is on the page.
    vi.stubGlobal("requestAnimationFrame", (draw: FrameRequestCallback) => {
      draw(0);
      return 0;
    });
    const before = problem("p", NORTHGATE);
    const messages = [...before.messages, { level: 1 as const, text: "Who else reads this?" }];
    answers["PUT /draft-reviews/review/problems/p/level"] = () =>
      Response.json(finished("send", [], [{ ...before, level: 1, nextLevel: 2, messages }]));
    const user = await open(finished("send", [], [before]));
    await user.click(screen.getByRole("button", { name: "Give me a hint" }));
    await waitFor(() => expect(document.activeElement).toHaveTextContent("Who else reads this?"));
  });

  it("says when fixing only the marked places would not have been enough", async () => {
    await open(finished("fix", [], [problem("p", NORTHGATE)]));
    expect(screen.getByText(/1 problem that you didn't mark would still/)).toBeInTheDocument();
  });
});

describe("the list", () => {
  const TITLE = "How you review AI drafts";

  it("shows the numbers about reviewing once a review is finished", async () => {
    judgment = {
      ...{ ...NO_NUMBERS, drafts: 5 },
      found: { count: 5, of: 5, rate: 1, range: { low: 0.65, high: 1 } },
      falseAlarms: { count: 0, of: 5, rate: 0, range: { low: 0, high: 0.35 } },
    };
    await visit("/exercises");
    const numbers = within(await screen.findByRole("region", { name: TITLE }));
    expect(numbers.getByText(/^From your first review of each of 5 drafts\./)).toBeVisible();
    expect(numbers.getByText(/^You found 5 of 5 planted problems \(100%\)/)).toBeVisible();
    expect(numbers.getByText(/^In 0 of 5 drafts you marked something/)).toBeVisible();
    expect(screen.getByText(/^Only you can see what you do here/)).toBeVisible();
  });

  it("tells drafts with the same title apart, by a number that says nothing else", async () => {
    await visit("/exercises");
    const links = (await screen.findAllByRole("rowheader")).map(
      (row) => within(row).getByRole("link").textContent,
    );
    expect(links).toEqual(["Email 1: The list", "Workpaper 7: Payables", "Workpaper 10: Payables"]);
    cleanup();
    // The same number on its own page, so that it can be found again.
    await open(null);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Email 1: The list");
    expect(document.title).toBe("Email 1: The list · Groundwork");
  });

  it("has no numbers before that", async () => {
    await visit("/exercises");
    expect(await screen.findByRole("link", { name: "Email 1: The list" })).toBeVisible();
    expect(screen.queryByText(TITLE)).not.toBeInTheDocument();
  });
});
