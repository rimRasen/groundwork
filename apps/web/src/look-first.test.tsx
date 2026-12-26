/** Looking before the first check (M5.8), in jsdom against a pretend API. */
import { QueryClientProvider } from "@tanstack/react-query";
import { createMemoryHistory, RouterProvider } from "@tanstack/react-router";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Thread } from "./components/work/conversations";
import { ASK_AGAIN_MS, type CheckView, type Finding } from "./components/work/use-check";
import type { WorkpaperContent } from "./components/work/work-items";
import { createApp } from "./router";

const NOW = new Date(2026, 11, 8, 10, 0);
const CLIENT = "We do the same for another client.";
const REFERENCE = "The total in C-2 is €4,200.";
const TEXT = `Dear Ben,\n\n${CLIENT}\n\n${REFERENCE}`;
const none = { initials: "", date: "" };
const sheet: WorkpaperContent = {
  header: { client: "T", period_end: "", reference: "C-2", title: "Bank", objective: "" },
  signoff: { preparer: none, reviewer: none },
  lines: [
    {
      ...{ row: 10, description: "Account 1", source: "", tick: "B" },
      ...{ per_client: 1200, per_audit: 0, difference: null },
    },
  ],
  totals: { row: 12, per_client: 1200, per_audit: 0, difference: null, tick: "^" },
  trial_balance: { row: 13, reference: "B-1", amount: 0, tick: "T" },
  unreconciled: { row: 14, amount: -5 },
  legend: [{ row: 17, symbol: "B", meaning: "Agreed to bank" }],
  conclusion: { row: 21, text: "Cash exists." },
};

type Review = NonNullable<CheckView["selfReview"]>;
type Mark = Review["marks"][number];
const finding = (quote: string | null, threadId: string): Finding => {
  const start = TEXT.indexOf(quote ?? "");
  const span = quote === null ? null : { start, end: start + quote.length };
  return { id: threadId, threadId, kind: "problem", location: "email.body", span, quote };
};
const FINDINGS = [
  finding(null, "whole"),
  finding("another client", "client"),
  finding("C-2", "ref"),
];
const thread = (id: string): Thread => {
  const text = `Take another look at ${id}.`;
  const said = { id: text, author: "mentor", level: 0, source: "template", text } as const;
  return {
    ...{ id, state: "open", kind: "problem", level: 0, nextLevel: 1, pending: false },
    ...{ outcome: null, dispute: null, section: null, rule: null, exampleFirst: false },
    places: FINDINGS.filter((one) => one.threadId === id),
    messages: [{ ...said, createdAt: NOW.toISOString() }],
  };
};
const viewOf = (selfReview: Review | null, part: Partial<CheckView> = {}): CheckView => ({
  ...{ checkId: "check", revision: 1, trigger: "check", status: "done" },
  ...{ startedAt: NOW.toISOString(), finishedAt: NOW.toISOString() },
  findings: FINDINGS,
  threads: [thread("ref"), thread("whole"), thread("client")],
  selfReview,
  lessHelp: [],
  hidden: 0,
  newVersion: null,
  ...part,
});
const mark = (words: string, threadIds: string[] | null): Mark => {
  const start = TEXT.indexOf(words);
  const span = { start, end: start + words.length };
  return { location: "email.body", span, quote: words, threadIds };
};

let state: string;
let isPaper: boolean;
let text: string;
let updatedAt: string;
let next: CheckView;
let checked: CheckView | undefined;
let refusal: (() => Response) | undefined;
/** What was sent with each check or submit. */
let sent: { path: string; body: { selfReview?: { marks: unknown[]; looksClean: boolean } } }[];

const json = (body: unknown, status = 200) => Response.json(body, { status });
async function pretendApi(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const path = String(input).replace(/^\/api/, "");
  const body = typeof init?.body === "string" ? JSON.parse(init.body) : undefined;
  if (path === "/me") {
    const user = { id: "jo", name: "Jo", email: "jo@firm.test" };
    return json({
      user,
      organization: { id: "firm", name: "Firm" },
      role: "junior",
      textGoesTo: [],
    });
  }
  if (path === "/engagements") return json({ engagements: [] });
  if (path.endsWith("/missed-problems")) return json({ reports: [] });
  if (/\/(check|submit)$/.test(path)) {
    if (init?.method !== "POST") {
      return checked ? json(checked) : json({ error: { code: "not_checked_yet" } }, 404);
    }
    sent.push({ path, body });
    if (refusal) return refusal();
    state = path.endsWith("submit") ? "submitted" : "checked";
    checked = next;
    return json(next);
  }
  if (init?.method === "PUT") {
    text = body.content.body;
    updatedAt = new Date(Date.parse(updatedAt) + 1).toISOString();
    return json({ revision: 1, updatedAt });
  }
  const to = { type: "client", client: "TWB", name: "Ben Clarke" };
  const email = { to, subject: "Ledger", body: text, attachments: [] };
  return json({
    ...{ id: "item", type: isPaper ? "workpaper" : "email", content: isPaper ? sheet : email },
    ...{ state, aiAssisted: false, revision: 1, updatedAt },
    submittedAt: state === "submitted" ? NOW.toISOString() : null,
    engagement: { code: "TWB-FY26", client: "TWB" },
  });
}

const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
const wait = (ms = 0) => act(() => vi.advanceTimersByTimeAsync(ms));
const panel = () => within(screen.getByRole("complementary", { name: "Mentor" }));
const press = async (name: string | RegExp) => {
  await user.click(screen.getByRole("button", { name }));
  await wait();
};
const result = () => panel().getByRole("region", { name: "What you marked before the check" });
const list = (name: string) =>
  within(result())
    .getAllByRole("listitem")
    .filter((item) => item.parentElement?.getAttribute("aria-labelledby"))
    .filter((item) => within(result()).getByRole("list", { name }).contains(item))
    .map((item) => item.textContent);

async function open() {
  const { router, queryClient } = createApp(
    createMemoryHistory({ initialEntries: ["/work/item"] }),
  );
  const { unmount } = render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  await screen.findByRole("button", { name: "Check my work" });
  return unmount;
}

beforeEach(() => {
  vi.useFakeTimers({ now: NOW });
  vi.stubGlobal("jest", { advanceTimersByTime: vi.advanceTimersByTime });
  vi.stubGlobal("fetch", vi.fn(pretendApi));
  vi.stubGlobal("scrollTo", vi.fn());
  sessionStorage.clear();
  [state, isPaper, text, updatedAt] = ["draft", false, TEXT, NOW.toISOString()];
  [next, checked, refusal, sent] = [viewOf(null), undefined, undefined, []];
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("before the first check", () => {
  it("marks two of three places, says so, and opens the third", async () => {
    await open();
    await press("Mark places");
    expect(screen.queryByRole("textbox")).toBeNull();
    await press(CLIENT);
    await press("Dear Ben,");
    await press("The message");
    // A second click takes it away again.
    await press(/^Dear Ben,/);
    const marks = within(panel().getByRole("list", { name: "Your marks" }));
    expect(marks.getAllByRole("listitem").map((item) => item.textContent)).toEqual([
      `1“${CLIENT}”Remove`,
      "2Something missing: The messageRemove",
    ]);
    next = viewOf({
      looksClean: false,
      marks: [
        mark(CLIENT, ["client"]),
        { location: "email.body", span: null, quote: null, threadIds: ["whole"] },
      ],
      result: { spotted: 2, total: 3, missed: ["ref"] },
    });
    await press("Check with my marks");
    const { threadIds: _, quote: __, ...place } = mark(CLIENT, []);
    expect(sent).toEqual([
      {
        path: "/work-items/item/check",
        body: {
          selfReview: {
            ...{ updatedAt: NOW.toISOString(), looksClean: false },
            marks: [place, { location: "email.body", span: null }],
          },
        },
      },
    ]);
    expect(within(result()).getByText("You spotted 2 of 3.")).toHaveFocus();
    expect(list("You spotted")).toEqual([`“${CLIENT}”`, "Something missing: The message"]);
    expect(list("You didn't mark")).toEqual(["“C-2” in the message"]);
    expect(within(result()).queryByText("Marked, not flagged by the check")).toBeNull();
    expect(document.querySelector('[data-thread="ref"]')).toHaveTextContent("Give me a hint");
    expect(document.querySelector('[data-thread="whole"]')).not.toHaveTextContent("Give me a hint");
    // Writing goes on, and there is nothing more to mark.
    expect(screen.getByLabelText("Message")).toHaveValue(TEXT);
    expect(screen.queryByRole("button", { name: "Mark places" })).toBeNull();
    expect(sessionStorage.getItem("groundwork:look:jo:item")).toBeNull();
  });

  it("is skipped with one click, and then nothing is sent or shown", async () => {
    const unmount = await open();
    await press("Check my work");
    expect(sent).toEqual([{ path: "/work-items/item/check", body: {} }]);
    expect(panel().queryByRole("region", { name: /What you marked/ })).toBeNull();
    unmount();

    // Also with marks that were made already.
    [state, checked, sent] = ["draft", undefined, []];
    await open();
    await press("Mark places");
    await press(CLIENT);
    await press("Skip and check");
    expect(sent).toEqual([{ path: "/work-items/item/check", body: {} }]);
    expect(panel().getByRole("heading", { name: "Mentor" })).toHaveFocus();
  });

  it("can say that it's clean: when it is, and when it isn't", async () => {
    const unmount = await open();
    const nothing = { spotted: 0, total: 0, missed: [] };
    next = viewOf({ looksClean: true, marks: [], result: nothing }, { findings: [], threads: [] });
    await press("I think it's clean");
    expect(sent[0]?.body.selfReview).toMatchObject({ looksClean: true, marks: [] });
    expect(result()).toHaveTextContent("You thought it's clean, and the check found nothing");
    unmount();

    [state, checked] = ["draft", undefined];
    const missed = ["client", "ref", "whole"];
    next = viewOf({ looksClean: true, marks: [], result: { spotted: 0, total: 3, missed } });
    await open();
    await press("I think it's clean");
    expect(result()).toHaveTextContent(
      /^You thought it's clean\. The check found 3 things to look at again\.$/,
    );
  });

  it("keeps marks while the text changes and after a reload, and drops the changed ones", async () => {
    const unmount = await open();
    await press("Mark places");
    await press(CLIENT);
    await press(REFERENCE);
    await press("Back to writing");
    const changed = `Hello.\n\n${TEXT.replace("C-2", "our file")}`;
    for (const value of [`Hello.\n\n${TEXT}`, changed]) {
      fireEvent.change(screen.getByLabelText("Message"), { target: { value } });
    }
    expect(panel().getByText("One mark is gone, because that place has changed.")).toBeVisible();
    await wait(2_000);
    unmount();
    await open();
    expect(panel().getByText(`“${CLIENT}”`)).toBeVisible();
    // The ordinary button takes them along, with the version that they are in.
    await press("Check my work");
    const start = changed.indexOf(CLIENT);
    expect(sent[0]?.body.selfReview).toEqual({
      ...{ updatedAt, looksClean: false },
      marks: [{ location: "email.body", span: { start, end: start + CLIENT.length } }],
    });
  });

  it("goes along with submitting", async () => {
    await open();
    await press("Mark places");
    await press(CLIENT);
    await press("Submit");
    const dialog = within(await screen.findByRole("dialog"));
    await user.click(dialog.getByRole("button", { name: "Submit" }));
    await wait();
    expect(sent).toMatchObject([
      { path: "/work-items/item/submit", body: { selfReview: { looksClean: false } } },
    ]);
  });

  it("shows the result when another tab was faster", async () => {
    await open();
    await press("Mark places");
    await press(CLIENT);
    refusal = () => {
      [state, checked] = ["checked", next];
      return json({ error: { code: "already_checked" } }, 409);
    };
    await press("Check with my mark");
    expect(await screen.findByRole("alert")).toHaveTextContent("your marks weren't compared");
    expect(await screen.findByText("Take another look at ref.")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Mark places" })).toBeNull();
  });

  it("can submit a workpaper that another tab has checked, on the second try", async () => {
    isPaper = true;
    await open();
    await press("Mark places");
    await press("An entry in the legend");
    refusal = () => {
      [state, checked, refusal] = ["checked", next, undefined];
      return json({ error: { code: "already_checked" } }, 409);
    };
    await press("Submit");
    const dialog = within(await screen.findByRole("dialog"));
    await user.click(dialog.getByRole("button", { name: "Submit" }));
    await wait();
    expect(dialog.getByRole("alert")).toHaveTextContent("your marks weren't compared");
    await user.click(dialog.getByRole("button", { name: "Submit" }));
    await wait();
    expect(sent.map(({ body }) => Boolean(body.selfReview))).toEqual([true, false]);
    expect(state).toBe("submitted");
  });

  it("works on the cells of a workpaper", async () => {
    isPaper = true;
    await open();
    await press("Mark places");
    await user.click(document.querySelector('[data-cell="F10"]') as HTMLElement);
    await press("An entry in the legend");
    expect(panel().getByText("Cell F10")).toBeVisible();
    await press("Check with my marks");
    expect(sent[0]?.body.selfReview?.marks).toEqual([
      { location: "wp.lines", span: { cells: ["F10"] } },
      { location: "wp.legend", span: null },
    ]);
  });
});

describe("the result", () => {
  it("says no number before the check is complete", async () => {
    await open();
    await press("Mark places");
    await press(CLIENT);
    const marks = [mark(CLIENT, null)];
    const running = { status: "running", finishedAt: null } as const;
    next = viewOf({ looksClean: false, marks, result: null }, running);
    await press("Check with my mark");
    expect(result()).toHaveTextContent(
      /^What you marked is compared once the check is complete\.$/,
    );
    checked = viewOf({
      ...{ looksClean: false, marks: [mark(CLIENT, ["client"])] },
      result: { spotted: 1, total: 3, missed: ["ref", "whole"] },
    });
    await wait(ASK_AGAIN_MS);
    expect(await panel().findByText("You spotted 1 of 3.")).toBeVisible();
    // One that was missed is one click away.
    await user.click(within(result()).getByRole("button", { name: "The whole message" }));
    expect(document.querySelector('[data-thread="whole"]')).toHaveTextContent("Give me a hint");
  });

  it("calls a mark without a finding not flagged, and leads to reporting it", async () => {
    state = "checked";
    checked = viewOf({
      ...{ looksClean: false, marks: [mark("Dear Ben,", [])] },
      result: { spotted: 0, total: 3, missed: ["client", "ref", "whole"] },
    });
    await open();
    expect(await panel().findByText("You spotted 0 of 3.")).toBeVisible();
    expect(list("Marked, not flagged by the check")).toEqual(["“Dear Ben,”"]);
    expect(result()).toHaveTextContent("The check can miss things.");
    expect(result()).not.toHaveTextContent(/wrong mark|mistake|failed/i);
    await user.click(within(result()).getByRole("button", { name: /^Go to/ }));
    const report = screen.getByRole("region", { name: "Did Groundwork miss something?" });
    expect(report).toHaveFocus();
  });
});
