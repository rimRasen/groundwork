/** Workpapers in any layout, on every page that shows one, in jsdom against a pretend API (M17.6). */
import { QueryClientProvider } from "@tanstack/react-query";
import { createMemoryHistory, RouterProvider } from "@tanstack/react-router";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { otherSheet } from "./components/work/other-sheet";
import type { CheckView, Finding } from "./components/work/use-check";
import { forOthers } from "./components/work/work-items";
import { createApp } from "./router";

const NOW = "2026-12-08T10:00:00.000Z";
const SHEET = otherSheet();
const finding = (id: string, part: Partial<Finding>): Finding => ({
  ...{ id, threadId: id, kind: "problem", location: "wp.lines", span: null, quote: null },
  ...part,
});
const checkOf = (findings: Finding[]): CheckView => ({
  ...{ checkId: "check", revision: 1, trigger: "check", status: "done" },
  ...{ startedAt: NOW, finishedAt: NOW, findings, threads: [], selfReview: null },
  ...{ lessHelp: [], hidden: 0, newVersion: null },
});

type Answer = (init: RequestInit | undefined) => unknown;
let role: "junior" | "manager" | "admin";
let answers: Record<string, Answer>;
let sent: { request: string; body: unknown }[];
const paper = (part: object = {}) => ({
  ...{ id: "paper", type: "workpaper", content: null, sheet: SHEET, notApplying: [] },
  ...{ state: "draft", aiAssisted: false, revision: 1, updatedAt: NOW, submittedAt: null },
  ...{ closedAt: null, engagement: { code: "BRO-2026-AUD", client: "BRO" } },
  ...part,
});

async function pretendApi(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const path = String(input).replace(/^\/api/, "");
  const request = `${init?.method ?? "GET"} ${path}`;
  if (init?.body) {
    const { body } = init;
    sent.push({
      request,
      body: body instanceof FormData ? Object.fromEntries(body) : JSON.parse(String(body)),
    });
  }
  const answer = answers[request] ?? answers[request.replace(/\?.*/, "")];
  if (!answer) return Response.json({ error: { code: "work_item_not_found" } }, { status: 404 });
  const body = answer(init);
  return body instanceof Response ? body : Response.json(body);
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
const table = () => screen.findByRole("table", { name: "The workpaper, read-only" });
const at = (sheet: HTMLElement, cell: string) =>
  sheet.querySelector<HTMLElement>(`[data-cell="${cell}"]`);

beforeEach(() => {
  sent = [];
  answers = {
    "GET /me": () => ({
      ...{ user: { id: "me", name: "Me", email: "me@firm.test" }, role, textGoesTo: [] },
      organization: { id: "firm", name: "Firm" },
    }),
    "GET /engagements": () => ({ engagements: [] }),
    "GET /playbook": () => ({ documents: [], skills: [], rules: [] }),
    "GET /work-items/paper": () => paper(),
    "GET /work-items/paper/missed-problems": () => ({ reports: [] }),
    "GET /me/shared-examples": () => ({ examples: [] }),
  };
  vi.stubGlobal("fetch", vi.fn(pretendApi));
  vi.stubGlobal("scrollTo", vi.fn());
});
afterEach(() => vi.unstubAllGlobals());

describe("a sheet in the firm's own layout", () => {
  it("is shown with every cell where the junior has it", async () => {
    open("junior", "/work/paper");
    const sheet = await table();
    expect(within(sheet).getAllByRole("columnheader").slice(1)).toHaveLength(7);
    const cells = ["A1", "B2", "E7", "E9", "F8", "G5", "A18", "A19"];
    expect(cells.map((cell) => at(sheet, cell)?.textContent)).toEqual([
      ...["Tessmer Quayle PLLC · Testwork", "Brindlecove Outfitters", "Per books", "61,800"],
      ...["-500", "5", "Inventory of $154,300 exists.", "One count differed."],
    ]);
  });

  it("has the marks at its own cells, and none for what isn't on it", async () => {
    answers["GET /work-items/paper"] = () => paper({ state: "checked" });
    answers["GET /work-items/paper/check"] = () =>
      checkOf([
        finding("source", { span: { cells: ["C9"] } }),
        finding("reviewer", { location: "wp.signoff.reviewer" }),
        finding("totals", { location: "wp.totals" }),
        finding("legend", { location: "wp.legend" }),
      ]);
    open("junior", "/work/paper");
    const sheet = await table();
    await within(sheet).findAllByText("(look at this again)");
    const marked = [...sheet.querySelectorAll<HTMLElement>("[data-kind]")];
    expect(marked.map(({ dataset }) => dataset.cell)).toEqual([
      ...["C9", "D10", "E10", "F10", "B14", "C14"],
    ]);
    expect(screen.getByText(/^Not on your sheet: the explanation of the tick marks/)).toBeVisible();
  });

  it("can be looked over before the first check, along its own cells", async () => {
    open("junior", "/work/paper");
    await userEvent.click(await screen.findByRole("button", { name: "Mark places" }));
    const sheet = await screen.findByRole("grid");
    const first = at(sheet, "A2") as HTMLElement;
    expect(first).toHaveAttribute("tabindex", "0");
    first.focus();
    await userEvent.keyboard("{ArrowRight}");
    expect(at(sheet, "B2")).toHaveFocus();
    // Its text goes on over four columns, so below E2 is what stands under it.
    await userEvent.keyboard("{ArrowRight}{ArrowDown}");
    expect(at(sheet, "F3")).toHaveFocus();
    // What nobody could place can't be pointed at.
    expect(at(sheet, "A1")).not.toHaveAttribute("tabindex");
    expect(screen.queryByText(/entry in the legend/)).toBeNull();
  });

  it("looks the same to others, without what nobody could place", async () => {
    const sheet = forOthers(SHEET);
    answers["GET /admin/disputes"] = () => ({
      items: [
        {
          ...{ id: "one", status: "open", disputedOn: "2026-12-07", reason: null },
          ...{ rule: { id: "WP-REF-01", version: 1, newestVersion: 1, rule: RULE } },
          places: [finding("source", { span: { cells: ["C9"] } })],
          ...{ type: "workpaper", content: null, sheet },
        },
      ],
      next: null,
    });
    open("admin", "/disputes");
    const drawn = await table();
    expect(at(drawn, "C9")).toHaveAttribute("data-kind", "problem");
    expect(at(drawn, "B2")).toHaveTextContent("Brindlecove Outfitters");
    expect(drawn).not.toHaveTextContent("Tessmer Quayle");
  });

  it("says to an admin when what the rule asks for isn't on the sheet", async () => {
    answers["GET /admin/disputes"] = () => ({
      items: [
        {
          ...{ id: "one", status: "open", disputedOn: "2026-12-07", reason: null },
          ...{ rule: { id: "WP-REF-01", version: 1, newestVersion: 1, rule: RULE } },
          places: [finding("legend", { location: "wp.legend" })],
          ...{ type: "workpaper", content: null, sheet: forOthers(SHEET) },
        },
      ],
      next: null,
    });
    open("admin", "/disputes");
    expect(await screen.findByText(/isn't on this sheet, so no cell is marked/)).toBeVisible();
  });

  it("can be shared, and its page has it beside the other examples", async () => {
    answers["GET /team/juniors/lena"] = () => ({
      ...{ junior: { id: "lena", name: "Lena Fischer" }, month: "2026-11", months: ["2026-11"] },
      ...{ skills: [], sharedExamples: [], questions: [] },
      sharedSheets: [
        { id: "e1", type: "workpaper", title: "Inventory", note: "", sheet: forOthers(SHEET) },
      ],
    });
    open("manager", "/team/lena");
    expect(at(await table(), "E10")).toHaveTextContent("154,300");
  });

  it("is previewed for sharing without the cells that nobody could place", async () => {
    answers["GET /work-items/paper"] = () => paper({ state: "submitted", submittedAt: NOW });
    open("junior", "/work/paper");
    await userEvent.click(await screen.findByRole("button", { name: /^Share/ }));
    const form = within(await screen.findByRole("dialog"));
    expect(form.getByText(/couldn't place aren't shown/)).toBeVisible();
    expect(form.getByRole("table")).toHaveTextContent("Brindlecove");
    expect(form.getByRole("table")).not.toHaveTextContent("Tessmer");
  });
});

const RULE = {
  ...{ id: "WP-REF-01", title: "Sources", statement: "Every line has a source.", skill: "wp.ref" },
  ...{ severity: "major", source: { document: "WPS", section: "2" }, applies_to: "workpaper" },
  ...{
    applies_when: { scope: "item", when: [] },
    check: { type: "ai_judged", criterion: "c", hints: {} },
  },
  ...{ location: "wp.lines", examples: { good: "a", bad: "b" }, questions: ["q"], enabled: true },
};
