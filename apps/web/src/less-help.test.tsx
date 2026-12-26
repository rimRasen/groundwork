/** Help that fades (M6.7), in jsdom against a pretend API: what the page says is held back. */
import { QueryClientProvider } from "@tanstack/react-query";
import { createMemoryHistory, RouterProvider } from "@tanstack/react-router";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CheckView } from "./components/work/use-check";
import { createApp } from "./router";

const TEXT = "Dear Ben,\n\nThx for the ledger.";
const AT = "2026-12-08T10:00:00.000Z";
type Less = CheckView["lessHelp"][number];
const COUNTED: Less = {
  skill: { id: "comm.structure", name: "Email structure" },
  ...{ step: 2, opportunities: 40, problems: 3 },
};
const SILENT: Less = {
  skill: { id: "comm.tone", name: "Professional tone" },
  ...{ step: 3, opportunities: 60, problems: 1 },
};
const viewOf = (part: Partial<CheckView> = {}): CheckView => ({
  ...{ checkId: "check", revision: 1, trigger: "check", status: "done" },
  ...{ startedAt: AT, finishedAt: AT, findings: [], threads: [], selfReview: null },
  ...{ lessHelp: [COUNTED, SILENT], hidden: 2, newVersion: null },
  ...part,
});
/** Everything shown: one problem. */
const ALL = viewOf({
  findings: [
    {
      ...{ id: "f", threadId: "t", kind: "problem", location: "email.body" },
      ...{ span: { start: 11, end: 14 }, quote: "Thx" },
    },
  ],
  threads: [
    {
      ...{ id: "t", state: "open", kind: "problem", level: 0, nextLevel: 1, pending: false },
      ...{ outcome: null, dispute: null, section: null, rule: null, exampleFirst: false },
      places: [
        {
          ...{ id: "f", kind: "problem", location: "email.body" },
          ...{ span: { start: 11, end: 14 }, quote: "Thx" },
        },
      ],
      messages: [
        ...[{ id: "m", author: "mentor", level: 0, source: "template" } as const].map((one) => ({
          ...{ ...one, text: "Take another look at the first line.", createdAt: AT },
        })),
      ],
    },
  ],
  ...{ lessHelp: [], hidden: 0 },
});

let state: string;
let checked: CheckView;
let shown: () => Response;
let submits: { evenIfHeldBack?: boolean }[];
async function pretendApi(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const path = String(input).replace(/^\/api/, "");
  if (path === "/me") {
    const user = { id: "jo", name: "Jo", email: "jo@firm.test" };
    return Response.json({
      user,
      organization: { id: "firm", name: "Firm" },
      role: "junior",
      textGoesTo: [],
    });
  }
  if (path === "/engagements") return Response.json({ engagements: [] });
  if (path.endsWith("/missed-problems")) return Response.json({ reports: [] });
  if (path.endsWith("/check")) return Response.json(checked);
  if (path.endsWith("/show-everything")) return shown();
  if (path.endsWith("/submit")) {
    const body = JSON.parse(String(init?.body));
    submits.push(body);
    if (checked.lessHelp.length > 0 && !body.evenIfHeldBack) {
      return Response.json({ error: { code: "problems_held_back" } }, { status: 409 });
    }
    state = "submitted";
    checked = { ...ALL, checkId: "last", trigger: "submit" };
    return Response.json(checked);
  }
  const to = { type: "client", client: "TWB", name: "Ben Clarke" };
  return Response.json({
    ...{ id: "item", type: "email", state, aiAssisted: false, revision: 1, updatedAt: AT },
    content: { to, subject: "Ledger", body: TEXT, attachments: [] },
    submittedAt: state === "submitted" ? AT : null,
    engagement: { code: "TWB-FY26", client: "TWB" },
  });
}

async function open() {
  const history = createMemoryHistory({ initialEntries: ["/work/item"] });
  const { router, queryClient } = createApp(history);
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return within(await screen.findByRole("region", { name: "You get less help here" }));
}
const press = async (name: string) => userEvent.click(await screen.findByRole("button", { name }));

beforeEach(() => {
  state = "checked";
  checked = viewOf();
  submits = [];
  shown = () => {
    checked = ALL;
    return Response.json(ALL);
  };
  vi.stubGlobal("fetch", vi.fn(pretendApi));
  vi.stubGlobal("scrollTo", vi.fn());
});
afterEach(() => vi.unstubAllGlobals());

describe("what is held back", () => {
  it("is said in general, with the number that may be known, and why", async () => {
    const help = await open();
    expect(
      help.getByText("There are 2 more problems in this work that aren't marked."),
    ).toBeVisible();
    expect(help.getByText(/doesn't mean that all is fine/)).toBeVisible();
    await userEvent.click(help.getByText("Where, and why"));
    expect(help.getAllByRole("listitem").map((one) => one.textContent)).toEqual([
      "Email structure: only how many problems there are. 3 of your 40 checks in the 90 days before found a problem.",
      "Professional tone: nothing until you submit. 1 of your 60 checks in the 90 days before found a problem.",
    ]);
  });

  it("never lets the page say that nothing was found", async () => {
    checked = viewOf({ lessHelp: [SILENT], hidden: 0 });
    const help = await open();
    expect(help.getByText(/^In these skills it doesn't say whether/)).toBeVisible();
    expect(help.queryByText(/more problem/)).toBeNull();
    expect(screen.queryByText("Nothing found in this check.")).toBeNull();
    expect(screen.queryByText(/There is nothing to look at again/)).toBeNull();
    expect(screen.getByText(/there can be problems that aren't marked/)).toBeVisible();
    expect(screen.getByText(/Groundwork may have found it without telling you/)).toBeVisible();
  });

  it("tells no number before the check is complete", async () => {
    checked = viewOf({ status: "running", hidden: null });
    const help = await open();
    expect(help.getByText(/is shown once the check is complete/)).toBeVisible();
  });

  it("doesn't call the marks before the check complete either", async () => {
    const result = { spotted: 1, total: 2, missed: [] };
    checked = viewOf({ selfReview: { looksClean: false, marks: [], result } });
    await open();
    expect(screen.getByText(/^Of the 2 you can be told about, you spotted 1\./)).toBeVisible();
    expect(screen.queryByText("You spotted 1 of 2.")).toBeNull();
  });
});

describe("“Show me everything”", () => {
  it("shows it with one click", async () => {
    await open();
    await press("Show me everything");
    const said = await screen.findByText("Everything that Groundwork found is shown now.");
    await waitFor(() => expect(said).toHaveFocus());
    expect(screen.queryByRole("region", { name: "You get less help here" })).toBeNull();
    expect(screen.getByText("Take another look at the first line.")).toBeVisible();
  });

  it("says when it didn't work, and can be pressed again", async () => {
    const works = shown;
    shown = () => Response.json({ error: { code: "internal_error" } }, { status: 500 });
    const help = await open();
    await press("Show me everything");
    expect(await help.findByRole("alert")).toBeVisible();
    shown = works;
    await press("Show me everything");
    expect(await screen.findByText("Everything that Groundwork found is shown now.")).toBeVisible();
  });
});

describe("submitting", () => {
  const dialog = async () => within(await screen.findByRole("dialog"));

  it("stops at a problem that is held back, and shows it first", async () => {
    await open();
    await press("Submit");
    expect((await dialog()).getByText(/it says so before anything is submitted/)).toBeVisible();
    await userEvent.click((await dialog()).getByRole("button", { name: "Submit" }));
    expect(await (await dialog()).findByRole("alert")).toHaveTextContent(
      /problems that it hasn't shown you.*Nothing was submitted/,
    );
    await userEvent.click(
      (await dialog()).getByRole("button", { name: "Show me everything first" }),
    );
    expect(await screen.findByText("Everything that Groundwork found is shown now.")).toBeVisible();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(submits).toEqual([{}]);
  });

  it("goes on when the junior wants to, and then shows everything", async () => {
    await open();
    await press("Submit");
    await userEvent.click((await dialog()).getByRole("button", { name: "Submit" }));
    await userEvent.click(await (await dialog()).findByRole("button", { name: "Submit anyway" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(submits).toEqual([{}, { evenIfHeldBack: true }]);
    expect(await screen.findByText("Take another look at the first line.")).toBeVisible();
    expect(screen.queryByRole("region", { name: "You get less help here" })).toBeNull();
  });
});
