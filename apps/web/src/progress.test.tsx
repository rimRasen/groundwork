/** The junior's progress page in jsdom, against a pretend API: every state it can be in (M6.4). */
import { QueryClientProvider } from "@tanstack/react-query";
import { createMemoryHistory, RouterProvider } from "@tanstack/react-router";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { LastingRule, Progress } from "./components/progress/sentences";
import type { CheckView } from "./components/work/use-check";
import { createApp } from "./router";

type Estimate = Progress["skills"][number];
type Month = Estimate["months"][number];

const NAMES = ["2026-06", "2026-07", "2026-08", "2026-09", "2026-10", "2026-11"];
const month = (name: string, opportunities = 0, numbers: Partial<Month> = {}): Month => ({
  ...{ month: name, opportunities, problems: 0, rate: null, range: null },
  ...numbers,
});
const OCTOBER = month("2026-10", 20, {
  ...{ problems: 10, rate: 0.5, range: { low: 0.327, high: 0.673 } },
});
const NOVEMBER = month("2026-11", 20, {
  ...{ problems: 3, rate: 0.15, range: { low: 0.0599, high: 0.3239 } },
});
const empty = (id: string, area: string, name: string): Estimate => ({
  skill: { id, area, name },
  ...{ opportunities: 0, problems: 0, rate: null, range: null, label: "not_enough_evidence" },
  trend: { label: "not_enough_evidence", now: null, before: null },
  months: NAMES.map((one) => month(one)),
});
const period = ({ month: name, opportunities, problems, rate }: Month) => ({
  ...{ from: name, to: name, opportunities, problems, rate: rate ?? 0 },
});
/** The worked example, as the last 90 days show it. */
const DISCLAIMERS: Estimate = {
  ...empty("comm.disclaimers", "Client communication", "Disclaimers and assurance"),
  ...{ opportunities: 40, problems: 13, rate: 0.325, range: { low: 0.2177, high: 0.4545 } },
  label: "developing_or_needs_work",
  trend: { label: "improving", now: period(NOVEMBER), before: period(OCTOBER) },
  months: [...NAMES.slice(0, 4).map((one) => month(one)), OCTOBER, NOVEMBER],
};
const TONE = empty("comm.tone", "Client communication", "Professional tone");
const SIGNOFFS = empty("wp.signoffs", "Workpaper documentation", "Sign-offs");

let role: "junior" | "manager" | "admin";
let progress: Progress;
let lasting: LastingRule[];
let lessHelp: { skills: CheckView["lessHelp"] };
let respond: () => Response | Promise<Response>;

async function pretendApi(input: RequestInfo | URL): Promise<Response> {
  const path = String(input).replace(/^\/api/, "");
  if (path === "/me") {
    const user = { id: "lena", name: "Lena", email: "lena@firm.test" };
    return Response.json({
      user,
      organization: { id: "firm", name: "Firm" },
      role,
      textGoesTo: [],
    });
  }
  if (path === "/me/progress") return respond();
  if (path === "/me/lasting") return Response.json({ lasting });
  if (path === "/me/less-help") return Response.json(lessHelp);
  return Response.json({ error: { code: "not_found" } }, { status: 404 });
}

function open() {
  const history = createMemoryHistory({ initialEntries: ["/progress"] });
  const { router, queryClient } = createApp(history);
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return router;
}
const region = async (name: string) => within(await screen.findByRole("region", { name }));

beforeEach(() => {
  role = "junior";
  progress = {
    window: { from: "2026-09-10", to: "2026-12-08" },
    skills: [DISCLAIMERS, TONE, SIGNOFFS],
    coaching: { fixedYourself: 2, closed: 3 },
  };
  lasting = [];
  lessHelp = { skills: [] };
  respond = () => Response.json(progress);
  vi.stubGlobal("fetch", vi.fn(pretendApi));
  vi.stubGlobal("scrollTo", vi.fn());
});
afterEach(() => vi.unstubAllGlobals());

describe("a skill with evidence", () => {
  it("shows the label, the counts, the rate with its range, and the trend", async () => {
    open();
    const skill = await region("Disclaimers and assurance");
    expect(skill.getByText("Developing or Needs work")).toBeVisible();
    expect(
      skill.getByText("13 of 40 checks found a problem (33%), likely between 22% and 45%"),
    ).toBeVisible();
    expect(skill.getByText("Improving")).toBeVisible();
    expect(screen.getByText(/10 September to 8 December/)).toBeVisible();
  });

  it("explains the number in full, on request", async () => {
    open();
    const skill = await region("Disclaimers and assurance");
    const sentence =
      "On first drafts, 13 of 40 checks for Disclaimers and assurance found a problem (33%). Likely between 22% and 45%.";
    expect(skill.getByText(sentence)).not.toBeVisible();
    await userEvent.click(skill.getByText("Explain this number"));
    for (const text of [
      sentence,
      "Developing or Needs work: more checks will narrow this down.",
      "Improving: down from 50% in October.",
      "Measured before Groundwork's help. Other tools may have been used.",
    ]) {
      expect(skill.getByText(text)).toBeVisible();
    }
  });

  it("says the same in the chart's text and in the table as in the drawing", async () => {
    open();
    const skill = await region("Disclaimers and assurance");
    const chart = skill.getByRole("img", { name: /^Problem rate by month/ });
    expect(chart).toHaveAccessibleName(/June: No checks/);
    expect(chart).toHaveAccessibleName(/October: 10 of 20 .*\(50%\), likely between 33% and 67%/);
    expect(chart).toHaveAccessibleName(/November: 3 of 20 .*\(15%\), likely between 6% and 32%/);
    await userEvent.click(skill.getByText("Explain this number"));
    const rows = skill.getAllByRole("row").map((row) => row.textContent);
    expect(rows).toHaveLength(7);
    expect(rows[1]).toBe("JuneNo checks");
    expect(rows[5]).toMatch(/^October10 of 20 .*50%/);
  });

  it("leaves a gap for a month without a rate, never a zero or a line across", async () => {
    const [june, , august, september] = [
      ...[OCTOBER, OCTOBER, OCTOBER, NOVEMBER].map((one, i) => ({
        ...one,
        month: NAMES[i] as string,
      })),
    ];
    const tooFew = month("2026-07", 3);
    progress.skills = [
      {
        ...DISCLAIMERS,
        months: [june, tooFew, august, september, month("2026-10"), NOVEMBER] as Month[],
      },
    ];
    open();
    const chart = (await region("Disclaimers and assurance")).getByRole("img");
    expect(chart).toHaveAccessibleName(/July: 3 checks, too few for a rate/);
    // Five dots would be a zero for a month without a rate.
    expect(chart.querySelectorAll("circle")).toHaveLength(4);
    // Only August and September are neighbours.
    const lines = chart.querySelectorAll("polyline");
    expect(lines).toHaveLength(1);
    expect(lines[0]?.getAttribute("points")?.split(" ")).toHaveLength(2);
  });

  it.each([
    ["slipping", "Slipping"],
    ["no_clear_change", "No clear change yet"],
    ["not_enough_evidence", "Not enough evidence yet"],
  ] as const)("names the trend %s without an alarm", async (label, name) => {
    progress.skills = [{ ...DISCLAIMERS, trend: { ...DISCLAIMERS.trend, label } }];
    open();
    const said = (await region("Disclaimers and assurance")).getByText(name);
    expect(said).toBeVisible();
    expect(said.className).not.toMatch(/destructive|red/);
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

describe("a skill without enough evidence", () => {
  it("says how many checks there are, and shows no rate and no chart", async () => {
    progress.skills = [DISCLAIMERS, { ...TONE, opportunities: 3 }, SIGNOFFS];
    open();
    const skill = await region("Professional tone");
    expect(skill.getByText("Not enough evidence yet")).toBeVisible();
    expect(skill.getByText("Only 3 checks so far; a rate is shown from 5.")).toBeVisible();
    expect(skill.queryByRole("img")).toBeNull();
    expect(skill.queryByText(/%/)).toBeNull();
    expect((await region("Sign-offs")).getByText(/^No checks so far/)).toBeVisible();
  });

  it("still shows months from before the 90 days", async () => {
    const march = { ...OCTOBER, month: "2026-06" };
    const months = [march, ...NAMES.slice(1).map((one) => month(one))];
    progress.skills = [{ ...TONE, months }];
    open();
    const skill = await region("Professional tone");
    expect(skill.getByRole("img")).toHaveAccessibleName(/June: 10 of 20/);
    expect(skill.getByText("Numbers by month")).toBeVisible();
  });
});

describe("the page", () => {
  it("groups the skills by area, those with numbers first", async () => {
    progress.skills = [TONE, DISCLAIMERS, SIGNOFFS];
    open();
    const names = async (area: string) =>
      (await region(area)).getAllByRole("heading", { level: 3 }).map((one) => one.textContent);
    expect(await names("Client communication")).toEqual([
      "Disclaimers and assurance",
      "Professional tone",
    ]);
    expect(await names("Workpaper documentation")).toEqual(["Sign-offs"]);
  });

  it("says once how many problems the junior fixed, and that only they see it", async () => {
    open();
    const coaching = await region("Fixed by yourself");
    expect(coaching.getByText("You fixed 2 of 3 problems yourself.")).toBeVisible();
    expect(coaching.getByText(/^Only you can see this/)).toBeVisible();
  });

  it("leaves that out while there is nothing to say", async () => {
    progress.coaching = { fixedYourself: 0, closed: 0 };
    open();
    await region("Disclaimers and assurance");
    expect(screen.queryByRole("region", { name: "Fixed by yourself" })).toBeNull();
  });

  it("explains why fixing a problem doesn't change a rate", async () => {
    open();
    const how = await region("How to read these numbers");
    expect(how.getByText(/^Fixing a problem doesn't change the rate/)).toBeVisible();
    // "No checks so far" can be wrong for work whose rules aren't scored.
    expect(how.getByText(/a skill can show fewer checks/)).toBeVisible();
  });

  it("says what a manager gets and never gets, and links to it", async () => {
    open();
    const managers = await region("What your manager sees");
    expect(managers.getByText(/^Not this page/)).toBeVisible();
    expect(managers.getByText(/^Never /)).toHaveTextContent(/single mistake.*hints.*Short on time/);
    expect(managers.queryByText(/isn't ready yet/)).toBeNull();
    const link = managers.getByRole("link", { name: "See what your manager sees" });
    expect(link).toHaveAttribute("href", "/manager-view");
  });
});

describe("what the junior has made stick", () => {
  const TITLE = "What you've made stick";

  it("names the rules with the evidence for each, and that only they see it", async () => {
    lasting = [
      {
        rule: { id: "COMM-DIS-01", title: "Draft figures carry the draft disclaimer" },
        ...{ since: "2026-10-12", latest: "2026-12-03" },
        before: { opportunities: 10, problems: 4 },
        after: { opportunities: 12, problems: 0 },
      },
    ];
    open();
    const stuck = await region(TITLE);
    expect(stuck.getAllByRole("listitem")).toHaveLength(1);
    expect(stuck.getByText("Draft figures carry the draft disclaimer")).toBeVisible();
    expect(stuck.getByText(/4 of 10 first drafts had one/)).toBeVisible();
    expect(stuck.getByText(/on 12 October: none of 12, the latest on 3 December/)).toBeVisible();
    expect(stuck.getByText(/^Only you can see this/)).toBeVisible();
    expect(stuck.queryByText(/No rule to name yet/)).toBeNull();
  });

  it("says quietly that there is none yet", async () => {
    open();
    const stuck = await region(TITLE);
    expect(stuck.getByText(/^No rule to name yet/)).toBeVisible();
    expect(stuck.queryByRole("list")).toBeNull();
  });

  it("isn't mentioned while nothing has counted at all", async () => {
    progress.skills = [TONE, SIGNOFFS];
    open();
    await region("No numbers yet");
    expect(screen.queryByRole("region", { name: TITLE })).toBeNull();
  });
});

describe("how much help there is", () => {
  const TITLE = "How much help you get";

  it("names the skills with less, each with its step and the reason", async () => {
    const skill = { id: "comm.tone", name: "Professional tone" };
    const signoffs = { id: "wp.signoffs", name: "Sign-offs" };
    lessHelp = {
      skills: [
        { skill, step: 3, opportunities: 60, problems: 1 },
        { skill: signoffs, step: 2, opportunities: 25, problems: 0 },
      ],
    };
    open();
    const help = await region(TITLE);
    expect(help.getAllByRole("listitem").map((one) => one.textContent)).toEqual([
      "Professional tone: nothing until you submit. 1 of your 60 checks in the 90 days before found a problem.",
      "Sign-offs: only how many problems there are. 0 of your 25 checks in the 90 days before found a problem.",
    ]);
    expect(help.getByText(/goes back to more help by itself.*Only you can see this/)).toBeVisible();
  });

  it("says that everything is marked for now", async () => {
    open();
    const help = await region(TITLE);
    expect(help.getByText(/^For now, problems are marked in all skills/)).toBeVisible();
    expect(help.queryByRole("list")).toBeNull();
  });
});

describe("no evidence at all", () => {
  beforeEach(() => {
    progress.skills = [{ ...DISCLAIMERS, ...empty("a", "Client communication", "One") }, SIGNOFFS];
    progress.coaching = { fixedYourself: 0, closed: 0 };
  });

  it("says why, and which skills will be here, without a wall of empty cards", async () => {
    open();
    const none = await region("No numbers yet");
    expect(none.getByText(/shown to find problems reliably/)).toBeVisible();
    expect(none.getByText(/Your coaching works as usual/)).toBeVisible();
    expect(none.getByText("Sign-offs")).toBeVisible();
    expect(screen.queryByText("Not enough evidence yet")).toBeNull();
    expect(screen.queryByText(/%/)).toBeNull();
    // What holds for the numbers to come is still said.
    await region("What your manager sees");
  });

  it("isn't said when there is a single check", async () => {
    progress.skills = [TONE, { ...SIGNOFFS, opportunities: 1 }];
    open();
    await region("Sign-offs");
    expect(screen.queryByRole("region", { name: "No numbers yet" })).toBeNull();
  });
});

describe("getting the numbers", () => {
  it("says that it is loading", async () => {
    respond = () => new Promise(() => {});
    open();
    expect(await screen.findByText("Loading your progress…")).toBeVisible();
  });

  it("offers to try again after a failure", async () => {
    respond = () => Response.json({ error: { code: "internal_error" } }, { status: 500 });
    open();
    expect(await screen.findByRole("alert", {}, { timeout: 10_000 })).toBeVisible();
    expect(screen.queryByRole("region", { name: "No numbers yet" })).toBeNull();
    respond = () => Response.json(progress);
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    await region("Disclaimers and assurance");
    expect(screen.queryByRole("alert")).toBeNull();
  }, 15_000);

  it.each(["manager", "admin"] as const)("isn't open to a %s", async (who) => {
    role = who;
    const router = open();
    await waitFor(() => expect(router.state.location.pathname).not.toMatch(/^\/($|progress)/));
    expect(vi.mocked(fetch).mock.calls.map(([url]) => String(url))).not.toContain(
      "/api/me/progress",
    );
  });
});
