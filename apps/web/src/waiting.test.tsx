/** The line about what waits, on the page a junior and a manager open first (M9.3). */
import { QueryClientProvider } from "@tanstack/react-query";
import { createMemoryHistory, RouterProvider } from "@tanstack/react-router";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Waiting } from "./components/waiting";
import { createApp } from "./router";

let role: "junior" | "manager";
let waiting: Waiting[] | undefined;

async function pretendApi(input: RequestInfo | URL): Promise<Response> {
  const path = String(input).replace(/^\/api/, "");
  if (path === "/me") {
    const user = { id: "me", name: "Maya", email: "me@firm.test" };
    const organization = { id: "firm", name: "Firm" };
    return Response.json({ user, organization, role, textGoesTo: [] });
  }
  if (path === "/me/waiting" && waiting) return Response.json({ waiting });
  if (path === "/work-items") return Response.json({ items: [] });
  if (path === "/team/overview") {
    return Response.json({ month: null, months: [], summary: null, juniors: [] });
  }
  if (path === "/reports") return Response.json({ reports: [], deletedDrafts: [] });
  return Response.json({ error: { code: "internal_error" } }, { status: 500 });
}
async function open(path: string, title: string) {
  const { router, queryClient } = createApp(createMemoryHistory({ initialEntries: [path] }));
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  await screen.findByRole("heading", { level: 1, name: title });
  return router;
}
const work = () => open("/work", "My work");
const team = () => open("/team", "Team");
const line = () => screen.findByRole("region", { name: "Waiting for you" });
/** What it says, and where it leads. */
const links = async () => {
  await line();
  return screen
    .getAllByRole("link")
    .filter((link) => link.closest("section[aria-label='Waiting for you']"))
    .map((link) => [link.textContent, link.getAttribute("href")]);
};

const PAVEL = { id: "pavel", name: "Pavel Stern" };

beforeEach(() => {
  [role, waiting] = ["junior", []];
  vi.stubGlobal("fetch", vi.fn(pretendApi));
  vi.stubGlobal("scrollTo", vi.fn());
});
afterEach(() => vi.unstubAllGlobals());

describe("the junior's line", () => {
  it("leads to a shared report, an answer about a number, and one about a dispute", async () => {
    waiting = [
      { kind: "report_shared", count: 1, reportId: "r1" },
      { kind: "question_answered", count: 1, month: "2026-11" },
      { kind: "dispute_answered", count: 1, workItemId: "w1" },
    ];
    await work();
    expect(await links()).toEqual([
      ["A report about you is ready for your comments", "/reports/r1"],
      ["Your question about a number has an answer", "/manager-view?month=2026-11"],
      ["An admin answered you about something you disagreed with", "/work/w1"],
    ]);
  });

  it("counts, and leads to the list or the oldest", async () => {
    waiting = [
      { kind: "report_shared", count: 2, reportId: "r1" },
      { kind: "question_answered", count: 3, month: "2026-10" },
      { kind: "dispute_answered", count: 2, workItemId: "w1" },
    ];
    await work();
    expect(await links()).toEqual([
      ["2 reports about you are ready for your comments", "/reports"],
      ["3 of your questions about numbers have an answer", "/manager-view?month=2026-10"],
      ["An admin answered you about 2 things you disagreed with", "/work/w1"],
    ]);
  });
});

describe("the manager's line", () => {
  beforeEach(() => {
    role = "manager";
  });

  it("leads to a question, and to a report that waits for the next step", async () => {
    waiting = [
      { kind: "question", count: 1, junior: PAVEL, month: "2026-11" },
      { kind: "report_ready", count: 1, junior: PAVEL, reportId: "r1" },
    ];
    await team();
    expect(await links()).toEqual([
      ["Pavel Stern asked about a number", "/team/pavel?month=2026-11"],
      ["The report about Pavel Stern can be made final", "/reports/r1"],
    ]);
  });

  it("counts, and leads to the oldest question", async () => {
    waiting = [
      { kind: "question", count: 2, junior: PAVEL, month: "2026-10" },
      { kind: "report_ready", count: 2, junior: PAVEL, reportId: "r1" },
    ];
    await team();
    expect(await links()).toEqual([
      ["2 questions about numbers, the oldest from Pavel Stern", "/team/pavel?month=2026-10"],
      ["2 reports can be made final", "/reports"],
    ]);
  });
});

it.each(["nothing waits", "it can't be read"])("isn't there when %s", async (why) => {
  waiting = why === "nothing waits" ? [] : undefined;
  await work();
  await screen.findByText(/no work here yet/);
  await waitFor(() =>
    expect(vi.mocked(fetch).mock.calls.map(([url]) => url)).toContain("/api/me/waiting"),
  );
  expect(screen.queryByText("Waiting for you")).toBeNull();
  expect(screen.queryByRole("alert")).toBeNull();
});

it("is read again each time the page opens", async () => {
  waiting = [{ kind: "report_shared", count: 2, reportId: "r1" }];
  const router = await work();
  await line();
  await userEvent.click(screen.getByRole("link", { name: /2 reports/ }));
  await screen.findByRole("heading", { level: 1, name: "Reports" });
  waiting = [];
  await router.navigate({ to: "/work" });
  await screen.findByRole("heading", { level: 1, name: "My work" });
  await screen.findByText(/no work here yet/);
  expect(screen.queryByText("Waiting for you")).toBeNull();
});
