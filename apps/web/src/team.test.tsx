/** The manager's month at a glance in jsdom, against a pretend API: every state (M7.2). */
import { QueryClientProvider } from "@tanstack/react-query";
import { createMemoryHistory, RouterProvider } from "@tanstack/react-router";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { HardRules, TeamOverview } from "./components/manager-view/queries";
import type { Estimate, Month } from "./components/progress/sentences";
import { createApp } from "./router";

const NAMES = ["2026-06", "2026-07", "2026-08", "2026-09", "2026-10", "2026-11"];
const month = (name: string, opportunities = 0, numbers: Partial<Month> = {}): Month => ({
  ...{ month: name, opportunities, problems: null, rate: null, range: null },
  ...numbers,
});
const OCTOBER = month("2026-10", 20, {
  ...{ problems: 10, rate: 0.5, range: { low: 0.327, high: 0.673 } },
});
const NOVEMBER = month("2026-11", 20, {
  ...{ problems: 3, rate: 0.15, range: { low: 0.0599, high: 0.3239 } },
});
const period = ({ month: name, opportunities, problems, rate }: Month) => ({
  ...{ from: name, to: name, opportunities, problems: problems ?? 0, rate: rate ?? 0 },
});
const empty = (id: string, area: string, name: string): Estimate => ({
  skill: { id, area, name },
  ...{ opportunities: 0, problems: null, rate: null, range: null, label: "not_enough_evidence" },
  trend: { label: "not_enough_evidence", now: null, before: null },
  months: NAMES.map((one) => month(one)),
});
const NO_DISCLAIMERS = empty(
  "comm.disclaimers",
  "Client communication",
  "Disclaimers and assurance",
);
const DISCLAIMERS: Estimate = {
  ...NO_DISCLAIMERS,
  ...{ opportunities: 20, problems: 3, rate: 0.15, range: { low: 0.0599, high: 0.3239 } },
  label: "early_signal",
  trend: { label: "improving", now: period(NOVEMBER), before: period(OCTOBER) },
  months: [...NAMES.slice(0, 4).map((one) => month(one)), OCTOBER, NOVEMBER],
};
const TONE = empty("comm.tone", "Client communication", "Professional tone");
const SIGNOFFS = empty("wp.signoffs", "Workpaper documentation", "Sign-offs");
const unclear = (one: Estimate): Estimate => ({
  ...one,
  trend: { label: "no_clear_change", now: null, before: null },
});

let team: TeamOverview;
let hard: HardRules["rules"];
let instead: Record<string, () => Response | Promise<Response>>;
let requests: string[];

const refuse = (status: number, code: string, details: object = {}) =>
  Response.json({ error: { code, ...details } }, { status });

async function pretendApi(input: RequestInfo | URL): Promise<Response> {
  const path = String(input).replace(/^\/api/, "");
  requests.push(path);
  const other = instead[path];
  if (other) return other();
  const [page, chosen] = path.split("?month=");
  const about = { month: chosen ?? team.month };
  if (page === "/me") {
    const user = { id: "me", name: "Maya", email: "me@firm.test" };
    return Response.json({
      user,
      organization: { id: "firm", name: "Firm" },
      role: "manager",
      textGoesTo: [],
    });
  }
  if (page === "/team/overview") return Response.json({ ...team, ...about });
  if (page === "/playbook/hard-for-everyone") return Response.json({ ...about, rules: hard });
  if (page === "/team/juniors") {
    return Response.json({ juniors: team.juniors.map(({ id, name }) => ({ id, name })) });
  }
  const junior = team.juniors.find(({ id }) => page === `/team/juniors/${id}`);
  if (!junior) return refuse(404, "junior_not_found");
  const { skills, ...who } = junior;
  const rest = { months: team.months, skills, sharedExamples: [], questions: [] };
  return Response.json({ junior: who, ...about, ...rest });
}

function open(path = "/team") {
  const { router, queryClient } = createApp(createMemoryHistory({ initialEntries: [path] }));
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return router;
}
const region = async (name: string) => within(await screen.findByRole("region", { name }));
const grid = () => screen.findByRole("table", { name: "Skills in November 2026" });
/** The cell of a skill for a junior, found through the table's own headers. */
async function cell(skill: string, junior: string) {
  const table = within(await grid());
  const names = table.getAllByRole("columnheader").map((one) => one.textContent);
  const row = table.getByRole("rowheader", { name: skill }).closest("tr") as HTMLElement;
  return within(row.children[names.indexOf(junior)] as HTMLElement);
}

beforeEach(() => {
  team = {
    ...{ month: "2026-11", months: ["2026-11", "2026-10"], summary: null },
    juniors: [
      { id: "chloe", name: "Chloe Martin", skills: [] },
      {
        ...{ id: "lena", name: "Lena Fischer" },
        skills: [DISCLAIMERS, { ...TONE, opportunities: 3 }, SIGNOFFS],
      },
      { id: "omar", name: "Omar Haddad", skills: [unclear(DISCLAIMERS), TONE, SIGNOFFS] },
    ],
  };
  hard = [];
  instead = {};
  requests = [];
  vi.stubGlobal("fetch", vi.fn(pretendApi));
  vi.stubGlobal("scrollTo", vi.fn());
});
afterEach(() => vi.unstubAllGlobals());

describe("the table", () => {
  it("has a column per junior in the order of the API, and a row per skill by area", async () => {
    open();
    const table = within(await grid());
    expect(table.getAllByRole("columnheader").map((one) => one.textContent)).toEqual([
      ...["Skill", "Chloe Martin", "Lena Fischer", "Omar Haddad"],
    ]);
    expect(table.getAllByRole("rowheader").map((one) => one.textContent)).toEqual([
      ...["Client communication", "Disclaimers and assurance", "Professional tone"],
      ...["Workpaper documentation", "Sign-offs"],
    ]);
  });

  it("shows label, counts and trend, and explains them on request", async () => {
    open();
    const lena = await cell("Disclaimers and assurance", "Lena Fischer");
    expect(lena.getByText("Early signal")).toBeVisible();
    expect(lena.getByText("3 of 20 checks found a problem")).toBeVisible();
    expect(lena.getByText("Improving")).toBeVisible();
    const sentence = lena.getByText(/^On first drafts, 3 of 20 checks/);
    expect(sentence).not.toBeVisible();
    await userEvent.click(lena.getByText("Early signal"));
    expect(sentence).toHaveTextContent("(15%). Likely between 6% and 32%.");
    expect(lena.getByText("Improving: down from 50% in October.")).toBeVisible();
    expect(lena.getByText(/^October: 10 of 20 checks found a problem \(50%\)/)).toBeVisible();
    // Empty months: this answer can't tell whether nothing was checked or nothing recorded.
    expect(lena.queryByText(/September/)).toBeNull();
  });

  it("names what opens for people who don't see the table", async () => {
    open();
    const lena = await cell("Disclaimers and assurance", "Lena Fischer");
    const summary = lena.getByText("Early signal").closest("summary");
    expect(summary).toHaveTextContent("Early signal: Disclaimers and assurance, Lena Fischer");
  });

  it("keeps not recorded, no checks and too few checks apart", async () => {
    open();
    const kinds = [
      await cell("Professional tone", "Chloe Martin"),
      await cell("Professional tone", "Omar Haddad"),
      await cell("Professional tone", "Lena Fischer"),
      await cell("Disclaimers and assurance", "Lena Fischer"),
    ].map((one, index) => {
      const texts = ["Not recorded", "No checks", "3 checks, too few for a rate", "Early signal"];
      return one.getByText(texts[index] as string).closest("[data-cell]");
    });
    expect(kinds.map((one) => one?.getAttribute("data-cell"))).toEqual([
      ...["not-recorded", "no-checks", "too-few", "numbers"],
    ]);
    // Not only by words: each has a shape of its own.
    expect(new Set(kinds.map((one) => one?.className)).size).toBe(4);
    expect((await cell("Professional tone", "Lena Fischer")).queryByText(/%/)).toBeNull();
  });

  it("names a trend only when the data does", async () => {
    open();
    const omar = await cell("Disclaimers and assurance", "Omar Haddad");
    const [explained, atAGlance] = omar.getAllByText("No clear change yet.");
    expect(explained).not.toBeVisible();
    expect(atAGlance).toBeVisible();
    expect(omar.queryByText(/Improving|Slipping/)).toBeNull();
    // What keeps a reader from misjudging it stands above the table, not only in the fold.
    expect(screen.getByText(/^These numbers don't rank anyone/)).toHaveTextContent(
      "“No clear change yet” doesn't mean that nobody learned",
    );
  });

  it("still names a trend over three months when this month has too few checks", async () => {
    const lena = team.juniors[1] as TeamOverview["juniors"][number];
    const few = { opportunities: 3, problems: null, rate: null, range: null } as const;
    lena.skills = [{ ...DISCLAIMERS, ...few, label: "not_enough_evidence" }];
    open();
    const cellOf = await cell("Disclaimers and assurance", "Lena Fischer");
    expect(cellOf.getByText("3 checks, too few for a rate")).toBeVisible();
    expect(cellOf.getByText("Improving")).toBeVisible();
  });

  it("can be reached and scrolled with the keyboard", async () => {
    open();
    const scrolls = (await grid()).closest("section");
    expect(scrolls).toHaveAttribute("tabindex", "0");
    expect(scrolls).toHaveAccessibleName("Skills in November 2026");
  });

  it("shows one junior at a time on a small screen", async () => {
    open();
    const table = await grid();
    const hidden = () =>
      within(table)
        .getAllByRole("columnheader")
        .filter((one) => one.className.includes("max-md:hidden"))
        .map((one) => one.textContent);
    expect(hidden()).toEqual(["Lena Fischer", "Omar Haddad"]);
    await userEvent.selectOptions(screen.getByLabelText("Junior"), "Omar Haddad");
    expect(hidden()).toEqual(["Chloe Martin", "Lena Fischer"]);
  });
});

describe("before the table", () => {
  it("has one line, with the explanations folded behind it", async () => {
    open();
    const table = await grid();
    const line = screen.getByText(/^These numbers don't rank anyone/);
    expect(line).toBeVisible();
    for (const what of [/different work/, /few checks/, /why/])
      expect(line).toHaveTextContent(what);
    expect(line.compareDocumentPosition(table)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    const folded = [
      ...[/^First drafts of November 2026/, /alphabetical order/, /^A trend compares/],
      ...[/^The small charts/, /^The rate counts/, /^“Not recorded” means/, /^When a rule is hard/],
    ];
    for (const text of folded) {
      expect(screen.getByText(text)).not.toBeVisible();
    }
    await userEvent.click(screen.getByText("How to read this"));
    for (const text of folded) {
      expect(screen.getByText(text)).toBeVisible();
    }
    // Still said beside the numbers, and below them.
    expect(screen.getAllByText(/^Measured before Groundwork's help/)[0]).toBeVisible();
    await region("What these numbers can't tell");
  });
});

describe("it isn't a ranking", () => {
  it("says so, and has no total, average or score", async () => {
    open();
    await grid();
    expect(screen.getByText(/^These numbers don't rank anyone: juniors get/)).toBeVisible();
    expect(document.body.textContent).not.toMatch(/average|total|score|overall|best|worst/i);
    expect(screen.queryByRole("button", { name: /sort/i })).toBeNull();
    expect(document.querySelector("[aria-sort]")).toBeNull();
  });

  it("has no alarm, and no colour for good or bad", async () => {
    open();
    await grid();
    const names = [...document.querySelectorAll("main *")]
      .flatMap((one) => (one.getAttribute("class") ?? "").split(/\s+/))
      .filter((name) => !name.includes(":"));
    expect(names.join(" ")).not.toMatch(/destructive|red-|green-|amber-|sky-|chart-/);
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

it("says nothing about a junior that their own page doesn't say (D-013)", async () => {
  team.juniors = team.juniors.filter(({ id }) => id === "lena");
  open();
  const cells = [...(await grid()).querySelectorAll("[data-cell]")];
  const said = cells.flatMap((one) =>
    [...one.querySelectorAll("p, li, [data-label]")].map((part) => part.textContent ?? ""),
  );
  expect(said.length).toBeGreaterThan(8);
  cleanup();
  open("/team/lena");
  // The same component as the junior's "What my manager sees".
  const page = (await screen.findByRole("region", { name: "Lena Fischer, November 2026" }))
    .textContent as string;
  for (const sentence of said) {
    // The page has the month and its numbers in two cells of a table.
    const parts = sentence.replace(/\.$/, "").split(/^(\w+): (?=\d+ of)/);
    for (const part of parts.filter(Boolean)) expect(page).toContain(part);
  }
});

describe("the month", () => {
  it("can be another finished one, also for the links and the hard rules", async () => {
    const router = open();
    await grid();
    const choice = screen.getByLabelText("Month");
    await userEvent.selectOptions(choice, "October 2026");
    await screen.findByRole("table", { name: "Skills in October 2026" });
    expect(choice).toHaveFocus();
    expect(router.state.location.search).toEqual({ month: "2026-10" });
    await waitFor(() => expect(requests).toContain("/playbook/hard-for-everyone?month=2026-10"));
    await userEvent.click(screen.getByRole("link", { name: "Lena Fischer" }));
    await screen.findByRole("region", { name: "Lena Fischer, October 2026" });
    await userEvent.click(screen.getByRole("link", { name: "Back to the team" }));
    await screen.findByRole("table", { name: "Skills in October 2026" });
  });

  it("says when it isn't over", async () => {
    instead["/team/overview?month=2030-01"] = () =>
      refuse(422, "invalid_input", { fields: ["month"] });
    open("/team?month=2030-01");
    expect(await screen.findByText(/This month isn't over yet/)).toBeVisible();
    await userEvent.click(screen.getByRole("link", { name: "Show the last finished month" }));
    await grid();
  });
});

describe("hard for everyone", () => {
  const TITLE = "Hard for everyone: is the standard clear?";
  it("comes before the table, as a question to the standard and the training", async () => {
    hard = [{ id: "COMM-TONE-01", title: "Greets by name", skill: "comm.tone", juniors: 6 }];
    open();
    const table = await grid();
    const section = await region(TITLE);
    expect(await section.findByText("Greets by name")).toBeVisible();
    expect(section.getByText(/Professional tone/)).toBeVisible();
    expect(section.getByText(/at least half of the 6 juniors/i)).toBeVisible();
    // Whose numbers these are, and who can do something about it.
    await userEvent.click(screen.getByText("How to read this"));
    expect(screen.getByText(/not only your team/)).toBeVisible();
    expect(screen.getByText(/Your firm's admin can change/)).toBeVisible();
    expect(section.queryByRole("link")).toBeNull();
    const heading = screen.getByRole("heading", { name: TITLE });
    expect(heading.compareDocumentPosition(table)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });

  it("doesn't call it good news when there may be too few juniors to tell", async () => {
    open();
    const section = await region(TITLE);
    expect(await section.findByText(/fewer than 5 juniors/)).toBeVisible();
    expect(section.getByText(/can't say which/)).toBeVisible();
  });

  it("can fail without taking the table with it", async () => {
    instead["/playbook/hard-for-everyone?month=2026-11"] = () => refuse(500, "internal_error");
    open();
    await grid();
    expect(await (await region(TITLE)).findByRole("alert")).toBeVisible();
  });
});

describe("without numbers", () => {
  it("says once why no check has counted, and still leads to each junior", async () => {
    for (const junior of team.juniors) junior.skills = [NO_DISCLAIMERS, TONE, SIGNOFFS];
    open();
    const none = await region("No numbers yet");
    expect(none.getByText(/in the six months up to November 2026/)).toBeVisible();
    expect(none.getByText(/says nothing about how much or how well/)).toBeVisible();
    expect(none.getByText("Sign-offs")).toBeVisible();
    expect(screen.queryByRole("table")).toBeNull();
    expect(screen.queryByText(/%/)).toBeNull();
    const juniors = await region("Your juniors");
    expect(juniors.getAllByRole("link").map((one) => one.textContent)).toEqual([
      ...["Chloe Martin", "Lena Fischer", "Omar Haddad"],
    ]);
  });

  it("says that nobody's month was recorded, which isn't the same", async () => {
    for (const junior of team.juniors) junior.skills = [];
    team.months = ["2026-10"];
    open();
    const none = await region("Nothing recorded for November 2026");
    expect(none.getByText(/doesn't mean that nothing was checked/)).toBeVisible();
    expect(screen.getByLabelText("Month")).toHaveDisplayValue("November 2026");
    await region("Your juniors");
  });

  it("says when no junior is assigned", async () => {
    team = { ...team, months: [], juniors: [] };
    open();
    expect(await screen.findByText(/^No junior is assigned to you/)).toBeVisible();
    expect(screen.queryByLabelText("Month")).toBeNull();
  });
});

it("offers to try again after a failure", async () => {
  instead["/team/overview"] = () => refuse(500, "internal_error");
  open();
  expect(await screen.findByRole("alert")).toBeVisible();
  instead = {};
  await userEvent.click(screen.getByRole("button", { name: "Try again" }));
  await grid();
});
