/** Workpapers in any layout, on every page that shows one, in jsdom against a pretend API (M17.6). */
import { QueryClientProvider } from "@tanstack/react-query";
import { createMemoryHistory, RouterProvider } from "@tanstack/react-router";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { answer } from "./api";
import { createFollowing, followedFiles } from "./components/work/follow-file";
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
    expect(
      screen.getByText(/^Not in your workpaper: the explanation of the tick marks/),
    ).toBeVisible();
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
    expect(await screen.findByText(/isn't in this workpaper/)).toBeVisible();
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
    expect(form.getByText(/couldn't place are hidden/)).toBeVisible();
    expect(form.getByRole("table")).toHaveTextContent("Brindlecove");
    expect(form.getByRole("table")).not.toHaveTextContent("Tessmer");
  });
});

describe("how a sheet was read", () => {
  const reading = async () =>
    within(await screen.findByRole("region", { name: "How Groundwork read your workpaper" }));
  const LACKS = {
    missing: [
      { name: "objective", word: "Purpose", required: false },
      { name: "conclusion", word: "Result", required: true },
    ],
    notApplying: [{ id: "TW-PURP-01", title: "The purpose names the account" }],
  };

  it("is said before the first check, with the firm's headers beside our names", async () => {
    answers["GET /work-items/paper"] = () => paper(LACKS);
    open("junior", "/work/paper");
    const shown = await reading();
    expect(shown.getByText(/^Check the two amounts first/)).toBeVisible();
    const rows = shown.getAllByRole("row").map((row) => row.textContent);
    expect(rows).toContain("E: Per booksThe client's amount92,500");
    expect(rows).toContain("D: Per supportThe amount from your own work92,000");
    expect(rows).toContain("G: Follow-up“Follow-up”Counted again.");
    expect(
      shown.getByText(/The amount from your own work minus the client's amount/),
    ).toBeVisible();
    await userEvent.click(shown.getByText(/^All other parts/));
    expect(shown.getByText("12/31/2026 (read as 31 December 2026)")).toBeVisible();
    // What is missing, and what follows from it.
    expect(
      shown.getByText(/^The conclusion \(your firm writes “Result”\): .*check will tell/),
    ).toBeVisible();
    expect(shown.getByText(/^The objective .*doesn't have to be there/)).toBeVisible();
    expect(shown.getByText("A1: Tessmer Quayle PLLC · Testwork")).toBeVisible();
    expect(shown.getByText("The purpose names the account")).toBeVisible();
  });

  it("never shows a name that only the code has", async () => {
    answers["GET /work-items/paper"] = () => paper(LACKS);
    open("junior", "/work/paper");
    await reading();
    const text = document.body.textContent ?? "";
    expect(text).not.toMatch(/per_client|per_audit|sample_size|follow_up|period_end|TW-PURP/);
  });

  it("is folded once the sheet was checked", async () => {
    answers["GET /work-items/paper"] = () => paper({ ...LACKS, state: "checked" });
    answers["GET /work-items/paper/check"] = () => checkOf([]);
    open("junior", "/work/paper");
    const shown = await reading();
    await waitFor(() => expect(shown.getByText(/^Check the two amounts/)).not.toBeVisible());
    await userEvent.click(shown.getByText("How Groundwork read your workpaper"));
    expect(shown.getByText(/^Check the two amounts/)).toBeVisible();
  });

  it("is one line for our template", async () => {
    const { layout: _, ...content } = SHEET;
    answers["GET /work-items/paper"] = () => ({ ...paper({ content }), sheet: undefined });
    open("junior", "/work/paper");
    expect(await screen.findByText(/^This workpaper uses the template/)).toBeVisible();
    expect(screen.queryByRole("region", { name: /How Groundwork read/ })).toBeNull();
  });
});

const asks = (about: string, word: string) => ({
  ...{ about, wants: "column", from: "candidates", can_be_absent: true, word, isSignOff: false },
});
const AROUND = Object.entries({
  ...{ B11: "Item", D11: "Amount", E11: "Amount", B12: "Tents", D12: 92000, E12: 92500 },
}).map(([cell, value]) => ({ cell, value }));
const AMOUNTS = {
  questions: [
    {
      ...{ about: ["per_client", "per_audit"], why: "unknown_column" },
      candidates: [
        { cell: "D11", value: "Amount" },
        { cell: "E11", value: "Amount" },
      ],
      asks: [asks("per_client", "Per books"), asks("per_audit", "Per support")],
    },
  ],
  around: AROUND,
};
const DATES = {
  questions: [
    {
      ...{ about: ["period_end"], why: "date_order", options: ["month/day/year"] },
      candidates: [{ cell: "G2", value: "03/04/2027" }],
      asks: [{ about: "dates", wants: "setting", from: "none", can_be_absent: false }],
    },
  ],
  around: [{ cell: "G2", value: "03/04/2027" }],
};
const refuse = (status: number, error: object) => Response.json({ error }, { status });
const unclear = (asked: object) => refuse(422, { code: "sheet_unclear", ...asked });

describe("questions about a sheet", () => {
  const POST = "POST /work-items/workpaper";
  const user = userEvent.setup();
  const dialog = async () => within(await screen.findByRole("dialog"));
  const upload = async () => {
    answers["GET /engagements"] = () => ({
      engagements: [{ code: "BRO-2026-AUD", client: "BRO", clientName: "Brindlecove" }],
    });
    answers["GET /work-items"] = () => ({ items: [] });
    open("junior", "/work");
    await user.click(await screen.findByRole("button", { name: "Upload a workpaper" }));
    const form = await dialog();
    await user.upload(form.getByLabelText(/^File/), new File(["x"], "inventory.xlsx"));
    await user.click(form.getByRole("button", { name: "Upload" }));
    return form;
  };
  /** The first request asks about the amounts, the next one about dates, then it is stored. */
  const inTurn = (...turns: (() => unknown)[]) => {
    answers[POST] = () => turns.shift()?.();
  };
  const goOn = (form: Awaited<ReturnType<typeof dialog>>) =>
    user.click(form.getByRole("button", { name: "Next" }));
  const group = (form: Awaited<ReturnType<typeof dialog>>, name: string) =>
    within(form.getByRole("group", { name }));

  it("come one at a time, with the cells, what is below them and the sheet around", async () => {
    inTurn(
      () => unclear(AMOUNTS),
      () => unclear(DATES),
      () => ({ id: "paper", revision: 1 }),
    );
    const form = await upload();
    const heading = await form.findByRole("heading", { name: /Which column is which\?/ });
    expect(heading).toHaveFocus();
    // The file field has the file still, out of the way.
    expect(form.getByText("Your file: inventory.xlsx")).toBeVisible();
    const piece = form.getByRole("table", { name: "Part of your workpaper" });
    expect(at(piece, "E12")).toHaveTextContent("92,500");
    const client = group(form, "Which column has the client's amount?");
    expect(client.getByText(/“Per books”/)).toBeVisible();
    expect(client.getByRole("radio", { name: "E11: Amount" })).toHaveAccessibleDescription(
      "Below it: 92,500",
    );
    await user.click(client.getByRole("radio", { name: "E11: Amount" }));
    const audit = group(form, "Which column has the amount from your own work?");
    await user.click(audit.getByRole("radio", { name: "D11: Amount" }));
    await goOn(form);

    await form.findByRole("heading", { name: /How does your workpaper write dates/ });
    expect(form.queryByRole("group", { name: /client's amount/ })).toBeNull();
    await user.click(form.getByRole("radio", { name: /^The month first: .* 4 March 2027/ }));
    await goOn(form);
    expect(await table()).toBeVisible();

    const bodies = sent.map(({ body }) => body as Record<string, string>);
    expect(bodies.map(({ anyLayout }) => anyLayout)).toEqual(["true", "true", "true"]);
    const columns = [
      { about: "per_client", wants: "column", cells: ["E11"] },
      { about: "per_audit", wants: "column", cells: ["D11"] },
    ];
    const date = { about: "dates", wants: "setting", option: "month/day/year" };
    expect(bodies.map((body) => JSON.parse(body.answers ?? "null"))).toEqual([
      ...[null, columns, [...columns, date]],
    ]);
  });

  it("can be gone back to, and a wrong answer is said where it was given", async () => {
    inTurn(
      () => unclear(AMOUNTS),
      () => unclear(DATES),
      () => refuse(422, { code: "invalid_input", fields: ["answers"] }),
    );
    const form = await upload();
    await form.findByRole("heading", { name: /Which column is which/ });
    const pick = async (name: string, cell: string) =>
      user.click(group(form, name).getByRole("radio", { name: `${cell}: Amount` }));
    await pick("Which column has the client's amount?", "E11");
    await pick("Which column has the amount from your own work?", "E11");
    await goOn(form);
    expect(await form.findByText(/Each column can only be one thing/)).toBeVisible();
    expect(sent).toHaveLength(1);
    await pick("Which column has the amount from your own work?", "D11");
    await goOn(form);
    await form.findByRole("heading", { name: /How does your workpaper write dates/ });
    await user.click(form.getByRole("button", { name: "Back" }));
    await form.findByRole("heading", { name: /Which column is which/ });
    await pick("Which column has the client's amount?", "D11");
    await pick("Which column has the amount from your own work?", "E11");
    await goOn(form);
    expect(await form.findByRole("alert")).toHaveTextContent(/doesn't fit your workpaper/);
    expect(JSON.parse((sent[2] as { body: { answers: string } }).body.answers)).toHaveLength(2);
  });

  it("that only the spreadsheet can answer say so, and lead back to the file", async () => {
    inTurn(() =>
      unclear({
        questions: [
          {
            ...{ about: ["per_audit"], why: "not_a_number" },
            candidates: [{ cell: "D12", value: "see note" }],
            asks: [{ about: "per_audit", wants: "correction", from: "none" }],
          },
        ],
        around: AROUND,
      }),
    );
    const form = await upload();
    expect(await form.findByText(/Put numbers in these cells/)).toBeVisible();
    expect(form.getByRole("button", { name: "Next" })).toBeDisabled();
    await user.click(form.getByRole("button", { name: "Choose another file" }));
    expect(form.getByLabelText(/^File/)).toBeVisible();
    expect(form.getByRole("button", { name: "Upload" })).toBeDisabled();
  });

  it("aren't asked about a sheet that can't be read: it says why", async () => {
    inTurn(() => refuse(422, { code: "sheet_unreadable", why: "no_amounts" }));
    const form = await upload();
    expect(await form.findByRole("alert")).toHaveTextContent(/can't find an amount column/);
    expect(form.getByLabelText(/^File/)).toHaveFocus();
  });

  it("can be asked again, once there were any", async () => {
    const dates = { about: "dates", wants: "setting", option: "month/day/year" } as const;
    const layout = { ...SHEET.layout, answers: [{ choice: dates, said: [] }] };
    answers["GET /work-items/paper"] = () => paper({ sheet: { ...SHEET, layout } });
    answers["PUT /work-items/paper/workpaper"] = () => ({ revision: 1, updatedAt: NOW });
    open("junior", "/work/paper");
    await user.click(await screen.findByRole("button", { name: "Upload a new version" }));
    const form = await dialog();
    await user.upload(form.getByLabelText(/^File/), new File(["x"], "inventory.xlsx"));
    await user.click(form.getByLabelText(/^Ask me every question again/));
    await user.click(form.getByRole("button", { name: "Upload" }));
    await screen.findByText("New version uploaded.");
    expect(sent[0]?.body).toMatchObject({ askAgain: "true", anyLayout: "true" });
  });

  it("about a followed file leave the version before, until they are answered", async () => {
    const SAVED = "2026-12-08T11:00:00.000Z";
    const bytes = new Uint8Array([1, 2, 3]);
    const handle = {
      name: "inventory.xlsx",
      getFile: async () => new File([xlsx("two")], "inventory.xlsx", { lastModified: 2 }),
    };
    const turns = [() => unclear(AMOUNTS), () => ({ revision: 1, updatedAt: SAVED })];
    followedFiles.set(
      followedFiles.key("me", "paper"),
      createFollowing({
        ...{ handle, bytes, updatedAt: NOW, taken: new File([bytes], "a", { lastModified: 1 }) },
        send: async (_, { answers }) => {
          sent.push({ request: "save", body: answers });
          return answer(Promise.resolve(turnOf(turns)));
        },
      }),
    );
    open("junior", "/work/paper");
    await user.click(await screen.findByRole("button", { name: "Answer the question" }));
    expect(screen.getByText(/Answer a question about your last save/)).toBeInTheDocument();
    const form = await dialog();
    for (const [name, cell] of [
      ["Which column has the client's amount?", "E11"],
      ["Which column has the amount from your own work?", "D11"],
    ] as const) {
      await user.click(group(form, name).getByRole("radio", { name: `${cell}: Amount` }));
    }
    answers["GET /work-items/paper"] = () => paper({ updatedAt: SAVED });
    await goOn(form);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(screen.queryByText(/Answer a question about your last save/)).toBeNull();
    expect(document.activeElement).toHaveAttribute("data-follow");
    expect(sent.map(({ body }) => (body as unknown[] | undefined)?.length)).toEqual([undefined, 2]);
    followedFiles.forgetAll();
  });
});

const xlsx = (text: string) => `PK\x03\x04${text}PK\x05\x06${"\0".repeat(18)}`;
const turnOf = (turns: (() => unknown)[]) => {
  const body = turns.shift()?.();
  return body instanceof Response ? body : Response.json(body);
};
const RULE = {
  ...{ id: "WP-REF-01", title: "Sources", statement: "Every line has a source.", skill: "wp.ref" },
  ...{ severity: "major", source: { document: "WPS", section: "2" }, applies_to: "workpaper" },
  ...{
    applies_when: { scope: "item", when: [] },
    check: { type: "ai_judged", criterion: "c", hints: {} },
  },
  ...{ location: "wp.lines", examples: { good: "a", bad: "b" }, questions: ["q"], enabled: true },
};
