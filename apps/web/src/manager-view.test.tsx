/**
 * A manager's page about a junior, and the junior's "What my manager sees", in jsdom against
 * a pretend API (M7.3). One component draws both, so most of it is tested on both at once.
 */
import { QueryClientProvider } from "@tanstack/react-query";
import { createMemoryHistory, RouterProvider } from "@tanstack/react-router";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ManagerView, SharedExample } from "./components/manager-view/queries";
import type { Estimate, Month } from "./components/progress/sentences";
import type { EmailContent, WorkpaperContent } from "./components/work/work-items";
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
const DISCLAIMERS: Estimate = {
  ...empty("comm.disclaimers", "Client communication", "Disclaimers and assurance"),
  ...{ opportunities: 20, problems: 3, rate: 0.15, range: { low: 0.0599, high: 0.3239 } },
  label: "early_signal",
  trend: { label: "improving", now: period(NOVEMBER), before: period(OCTOBER) },
  months: [...NAMES.slice(0, 4).map((one) => month(one)), OCTOBER, NOVEMBER],
};
const TONE = empty("comm.tone", "Client communication", "Professional tone");
const SIGNOFFS = empty("wp.signoffs", "Workpaper documentation", "Sign-offs");

const EMAIL: EmailContent = {
  to: { type: "client", client: "TWB", name: "Ben Clarke" },
  ...{ subject: "Confirmation letters", body: "Dear Ben,\nthree letters are missing." },
  attachments: [],
};
const nobody = { initials: "", date: "" };
const SHEET: Omit<WorkpaperContent, "layout"> = {
  header: {
    ...{ client: "Tidewater", period_end: "31.12.2026", reference: "C-2" },
    ...{ title: "Bank", objective: "" },
  },
  signoff: { preparer: { initials: "LF", date: "08.12.2026" }, reviewer: nobody },
  lines: [],
  totals: { row: 12, per_client: 1, per_audit: 1, difference: 0, tick: "" },
  trial_balance: { row: 13, reference: "B-1", amount: 1, tick: "" },
  unreconciled: { row: 14, amount: 0 },
  legend: [],
  conclusion: { row: 21, text: "Cash exists." },
};
const SHARED_EMAIL = {
  ...{ id: "e1", type: "email", title: "Confirmation letters", content: EMAIL },
  note: "I asked without sounding impatient.",
} satisfies SharedExample;
const SHARED_SHEET = {
  ...{ id: "e2", type: "workpaper", title: "Bank", content: SHEET, note: "" },
} satisfies SharedExample;

type Who = "manager" | "junior";
let role: Who;
let view: ManagerView;
/** The junior's own list, as `GET /me/shared-examples` gives it. */
let mine: {
  id: string;
  workItemId: string;
  type: string;
  title: string;
  note: string;
  reports?: number;
}[];
let item: Record<string, unknown>;
let instead: Record<string, () => Response | Promise<Response>>;
let requests: { method: string; path: string; body?: unknown }[];

const refuse = (status: number, code: string, details: object = {}) =>
  Response.json({ error: { code, ...details } }, { status });

async function pretendApi(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const path = String(input).replace(/^\/api/, "");
  const method = init?.method ?? "GET";
  const body = init?.body ? JSON.parse(String(init.body)) : undefined;
  requests.push({ method, path, body });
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
  if (path === "/engagements") {
    const engagements = [{ code: "TWB-FY26", client: "TWB", clientName: "Tidewater" }];
    return Response.json({ engagements });
  }
  if (path === "/team/juniors") return Response.json({ juniors: [view.junior] });
  const [page, chosen] = path.split("?month=");
  if (page === "/team/overview") {
    const { month, months, skills, junior } = view;
    return Response.json({ month, months, juniors: [{ ...junior, skills }], summary: null });
  }
  if (page === "/playbook/hard-for-everyone") return Response.json({ month: chosen, rules: [] });
  if (page === (role === "manager" ? "/team/juniors/lena" : "/me/manager-view")) {
    return Response.json(chosen ? { ...view, month: chosen } : view);
  }
  if (role === "manager") return refuse(403, "forbidden");
  if (path === "/work-items/mail") return Response.json(item);
  if (path === "/me/shared-examples" && method === "POST") {
    mine = [{ id: "e1", type: "email", title: EMAIL.subject, ...body }, ...mine];
    return Response.json({ id: "e1" }, { status: 201 });
  }
  if (path === "/me/shared-examples") {
    const examples = mine.map((one) => ({
      reports: 0,
      ...one,
      sharedAt: "2026-12-04T10:00:00.000Z",
    }));
    return Response.json({ examples });
  }
  if (path === "/me/views") return Response.json({ views: [], next: null });
  if (path.startsWith("/me/shared-examples/") && method === "DELETE") {
    mine = mine.filter(({ id }) => !path.endsWith(id));
    return Response.json({ deleted: true });
  }
  return refuse(404, "work_item_not_found");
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
  return router;
}
const region = async (name: string) => within(await screen.findByRole("region", { name }));
/** What both of them see. */
const shared = (name = "Lena Fischer, November 2026") => screen.findByRole("region", { name });

beforeEach(() => {
  view = {
    junior: { id: "lena", name: "Lena Fischer" },
    ...{ month: "2026-11", months: ["2026-11", "2026-10"] },
    skills: [DISCLAIMERS, TONE, SIGNOFFS],
    sharedExamples: [SHARED_EMAIL, SHARED_SHEET],
    questions: [],
  };
  mine = [];
  instead = {};
  requests = [];
  item = {
    ...{ id: "mail", type: "email", content: EMAIL, state: "submitted", aiAssisted: true },
    ...{ revision: 2, updatedAt: "2026-12-04T10:00:00.000Z" },
    submittedAt: "2026-12-04T10:00:00.000Z",
    engagement: { code: "TWB-FY26", client: "TWB" },
  };
  vi.stubGlobal("fetch", vi.fn(pretendApi));
  vi.stubGlobal("scrollTo", vi.fn());
});
afterEach(() => vi.unstubAllGlobals());

describe("the manager and the junior", () => {
  const drawn = async (who: Who) => {
    open(who);
    await screen.findByText("Ben Clarke, Tidewater");
    const html = (await shared()).outerHTML.replace(/_r_\w+_/g, "id");
    cleanup();
    return html;
  };
  it("see exactly the same", async () => {
    expect(await drawn("junior")).toBe(await drawn("manager"));
  });

  it("see it under a heading that says whose page it is", async () => {
    open("manager");
    await screen.findByRole("heading", { level: 1, name: "Lena Fischer" });
    cleanup();
    open("junior");
    await screen.findByRole("heading", { level: 1, name: "What my manager sees" });
    expect(screen.getByText(/This is the page your manager opens about you/)).toBeVisible();
    // The team page is one click away, not another paragraph before the numbers.
    const team = screen.getByText(/^Your manager also has a page about the whole team/);
    expect(team).not.toBeVisible();
    await userEvent.click(screen.getByText("What else your manager sees"));
    expect(team).toBeVisible();
  });
});

describe.each(["manager", "junior"] as const)("the page of the %s", (who) => {
  it("shows a finished month's numbers with range, trend and explanation", async () => {
    open(who);
    const skill = await region("Disclaimers and assurance");
    expect(skill.getByText("Early signal")).toBeVisible();
    // Also in the table, which isn't unfolded yet.
    const [numbers] = skill.getAllByText(
      "3 of 20 checks found a problem (15%), likely between 6% and 32%",
    );
    expect(numbers).toBeVisible();
    await userEvent.click(skill.getByText("Explain this number"));
    expect(skill.getByText("Improving: down from 50% in October.")).toBeVisible();
    expect(await region("Client communication")).toBeDefined();
  });

  it("tells a month that wasn't recorded from one without checks", async () => {
    view.months = ["2026-11", "2026-10", "2026-09"];
    open(who);
    const chart = (await region("Disclaimers and assurance")).getByRole("img");
    expect(chart).toHaveAccessibleName(/August: Not recorded; September: No checks/);
  });

  it("names a trend without its periods, and says why there is no more", async () => {
    view.skills = [{ ...DISCLAIMERS, trend: { label: "slipping", now: null, before: null } }];
    open(who);
    const skill = await region("Disclaimers and assurance");
    expect(skill.getByText("Slipping")).toBeVisible();
    expect(skill.getByText(/^Slipping: this is how it was recorded/)).toBeVisible();
    expect(skill.queryByText(/No clear change/)).toBeNull();
  });

  it("doesn't call a finished month's checks the ones so far", async () => {
    view.skills = [DISCLAIMERS, { ...TONE, opportunities: 3 }, SIGNOFFS];
    open(who);
    const tone = await region("Professional tone");
    expect(tone.getByText("3 checks, too few for a rate")).toBeVisible();
    expect((await region("Sign-offs")).getByText("No checks")).toBeVisible();
    expect(screen.queryByText(/so far/)).toBeNull();
    expect(tone.queryByText(/%/)).toBeNull();
  });

  it("has one line before the numbers, with the explanations folded behind it", async () => {
    open(who);
    const shown = within(await shared());
    const line = shown.getByText(/^These numbers don't rank anyone/);
    expect(line).toBeVisible();
    for (const what of [/different work/, /few checks/, /No clear change yet/, /why/]) {
      expect(line).toHaveTextContent(what);
    }
    const [number] = shown.getAllByText(/^3 of 20 checks found a problem/);
    expect(line.compareDocumentPosition(number as HTMLElement)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
    const folded = [/^First drafts of November 2026/, /^The rate counts/, /^A trend compares/];
    for (const text of folded) {
      expect(shown.getByText(text)).not.toBeVisible();
    }
    await userEvent.click(shown.getByText("How to read this"));
    for (const text of folded) {
      expect(shown.getByText(text)).toBeVisible();
    }
    expect(shown.getAllByText(/^Measured before Groundwork's help/)[0]).toBeVisible();
  });

  it("says what the numbers can't tell", async () => {
    open(who);
    const limits = await region("What these numbers can't tell");
    expect(limits.getByText(/why/)).toBeVisible();
    expect(limits.getByText(/compare/)).toBeVisible();
    expect(limits.getByText(/by chance/)).toBeVisible();
    expect(limits.getByText(/^Never on this page: a single mistake/)).toBeVisible();
  });

  it("has no alarm, and no colour for good or bad", async () => {
    open(who);
    const all = [...(await shared()).querySelectorAll("*")].map((one) => one.getAttribute("class"));
    // `aria-invalid:border-destructive` belongs to every control and only shows on an error.
    const always = all
      .join(" ")
      .split(/\s+/)
      .filter((name) => !name.includes(":"));
    expect(always.join(" ")).not.toMatch(/destructive|red-|green-|amber-|sky-/);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("shows another month on request, and keeps the focus where it is", async () => {
    const router = open(who);
    const choice = await screen.findByLabelText("Month");
    expect(
      within(choice)
        .getAllByRole("option")
        .map((one) => one.textContent),
    ).toEqual(["November 2026", "October 2026"]);
    await userEvent.selectOptions(choice, "October 2026");
    await shared("Lena Fischer, October 2026");
    expect(router.state.location.search).toEqual({ month: "2026-10" });
    expect(screen.getByLabelText("Month")).toBe(choice);
    expect(choice).toHaveFocus();
    expect(choice).toHaveDisplayValue("October 2026");
  });

  it("says when a month can't be shown", async () => {
    const path = who === "manager" ? "/team/juniors/lena" : "/me/manager-view";
    instead[`GET ${path}?month=2030-01`] = () =>
      refuse(422, "invalid_input", { fields: ["month"] });
    const router = open(who, `${PAGE[who]}?month=2030-01`);
    expect(await screen.findByText(/This month isn't over yet/)).toBeVisible();
    await userEvent.click(screen.getByRole("link", { name: "Show the last finished month" }));
    await shared();
    expect(router.state.location.search).toEqual({});
  });

  it("ignores a month that isn't one", async () => {
    open(who, `${PAGE[who]}?month=soon`);
    await shared();
  });

  describe("without numbers", () => {
    it("says once why no check has counted, and that it says nothing about the work", async () => {
      view.skills = [TONE, SIGNOFFS];
      open(who);
      const none = await region("No numbers yet");
      expect(
        none.getByText(
          /No check has counted for Lena Fischer in the six months up to November 2026/,
        ),
      ).toBeVisible();
      expect(none.getByText(/says nothing about how much or how well/)).toBeVisible();
      expect(none.getByText("Sign-offs")).toBeVisible();
      expect(screen.queryByText("Not enough evidence yet")).toBeNull();
      expect(screen.queryByText(/%/)).toBeNull();
      // Shared work is there all the same.
      await region("Work that Lena Fischer chose to share");
    });

    it("says that this month wasn't recorded, which isn't the same", async () => {
      view.skills = [];
      view.months = ["2026-10"];
      open(who);
      const none = await region("Nothing recorded for November 2026");
      expect(none.getByText(/doesn't mean that nothing was checked/)).toBeVisible();
      expect(screen.getByLabelText("Month")).toHaveDisplayValue("November 2026");
      expect(screen.queryByRole("region", { name: "No numbers yet" })).toBeNull();
    });
  });

  describe("shared work", () => {
    it("is read as it was submitted, with the note, and without marks or a date", async () => {
      open(who);
      const examples = await region("Work that Lena Fischer chose to share");
      const mail = within(examples.getByRole("article", { name: "Confirmation letters" }));
      expect(mail.getByText("“I asked without sounding impatient.”")).toBeVisible();
      expect(mail.getByText(/three letters are missing/)).not.toBeVisible();
      await userEvent.click(mail.getByText("Read the submitted email"));
      expect(mail.getByText(/three letters are missing/)).toBeVisible();
      const paper = within(examples.getByRole("article", { name: "Bank" }));
      expect(paper.getByText("No note.")).toBeVisible();
      await userEvent.click(paper.getByText("Read the submitted workpaper"));
      expect(paper.getByRole("table")).toHaveTextContent("Cash exists.");
      expect((await shared()).querySelector("[data-mark], [data-kind]")).toBeNull();
      expect((await shared()).textContent).not.toMatch(/4 December|submitted on|shared on/i);
    });

    it("may be missing, which says nothing", async () => {
      view.sharedExamples = [];
      open(who);
      const examples = await region("Work that Lena Fischer chose to share");
      expect(examples.getByText(/^Nothing at the moment/)).toBeVisible();
    });
  });

  it("offers to try again after a failure", async () => {
    const path = who === "manager" ? "/team/juniors/lena" : "/me/manager-view";
    instead[`GET ${path}`] = () => refuse(500, "internal_error");
    open(who);
    expect(await screen.findByRole("alert")).toBeVisible();
    instead = {};
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    await shared();
  });
});

describe("a manager", () => {
  it("finds their juniors on the team page", async () => {
    open("manager", "/team");
    const link = await screen.findByRole("link", { name: "Lena Fischer" });
    await userEvent.click(link);
    await shared();
  });

  it("is told when a junior isn't theirs", async () => {
    instead["GET /team/juniors/lena"] = () => refuse(404, "junior_not_found");
    open("manager");
    await screen.findByRole("heading", { level: 1, name: "This page isn't here" });
    expect(screen.getByRole("link", { name: "Back to the team" })).toHaveAttribute("href", "/team");
  });

  it("can't share, stop sharing, or open the junior's page", async () => {
    open("manager");
    await shared();
    expect(screen.queryByRole("button", { name: /shar/i })).toBeNull();
    cleanup();
    const router = open("manager", "/manager-view");
    await waitFor(() => expect(router.state.location.pathname).toBe("/team"));
  });

  it("is the only one with pages about juniors", async () => {
    const router = open("junior", "/team/lena");
    await waitFor(() => expect(router.state.location.pathname).toBe("/work"));
    expect(requests.map(({ path }) => path)).not.toContain("/team/juniors/lena");
  });
});

describe("sharing", () => {
  const MAIL = "/work/mail";
  const press = async (name: string) =>
    userEvent.click(await screen.findByRole("button", { name }));
  const dialog = async () => within(await screen.findByRole("dialog"));

  it("shows beforehand what the manager will see, note included", async () => {
    open("junior", MAIL);
    await press("Share as an example");
    const box = await dialog();
    expect(box.getByText(/Problems that are still in it can be seen too/)).toBeVisible();
    expect(box.getByText(/^Not shown: earlier versions/)).toBeVisible();
    expect(box.getByText(/^It ends when/)).toHaveTextContent(/text of this work is deleted/);
    await userEvent.type(box.getByLabelText("Why this one? (optional)"), "Short and clear");
    const preview = within(box.getByRole("article", { name: "Confirmation letters" }));
    expect(preview.getByText("“Short and clear”")).toBeVisible();
    await userEvent.click(preview.getByText("Read the submitted email"));
    expect(preview.getByText(/three letters are missing/)).toBeVisible();
    // Nothing is sent before the junior says so.
    expect(requests.some(({ method }) => method === "POST")).toBe(false);
  });

  it("shares the work, and says so", async () => {
    open("junior", MAIL);
    await press("Share as an example");
    await userEvent.type((await dialog()).getByLabelText(/^Why this one/), "Short and clear");
    await press("Share with my manager");
    await waitFor(() => expect(screen.getByText(/^Shared\. /)).toHaveFocus());
    expect(requests).toContainEqual({
      ...{ method: "POST", path: "/me/shared-examples" },
      body: { workItemId: "mail", note: "Short and clear" },
    });
    expect(screen.queryByRole("button", { name: "Share as an example" })).toBeNull();
    expect(screen.getByRole("link", { name: "See what your manager sees" })).toBeVisible();
  });

  it("stops, after saying what that does", async () => {
    mine = [{ id: "e1", workItemId: "mail", type: "email", title: EMAIL.subject, note: "" }];
    open("junior", MAIL);
    await press("Stop sharing");
    expect((await dialog()).getByText(/your note is deleted/)).toBeVisible();
    await userEvent.click((await dialog()).getByRole("button", { name: "Stop sharing" }));
    await waitFor(() => expect(screen.getByText(/^No longer shared/)).toHaveFocus());
    await screen.findByRole("button", { name: "Share as an example" });
  });

  it("can also be stopped where the junior sees what the manager sees", async () => {
    mine = [{ id: "e1", workItemId: "mail", type: "email", title: EMAIL.subject, note: "" }];
    open("junior");
    const list = await region("What you share");
    const link = await list.findByRole("link", { name: "Confirmation letters" });
    expect(link).toHaveAttribute("href", MAIL);
    await press("Stop sharing “Confirmation letters”");
    view.sharedExamples = [];
    await userEvent.click((await dialog()).getByRole("button", { name: "Stop sharing" }));
    await waitFor(() => expect(screen.getByText(/^No longer shared/)).toHaveFocus());
    expect(await screen.findByText(/^Nothing at the moment/)).toBeVisible();
  });

  it("counts as stopped when another tab was faster", async () => {
    mine = [{ id: "e1", workItemId: "mail", type: "email", title: EMAIL.subject, note: "" }];
    instead["DELETE /me/shared-examples/e1"] = () => {
      mine = [];
      return refuse(404, "example_not_found");
    };
    open("junior", MAIL);
    await press("Stop sharing");
    await userEvent.click((await dialog()).getByRole("button", { name: "Stop sharing" }));
    expect(await screen.findByText(/^No longer shared/)).toBeVisible();
  });

  it("keeps the dialog and the note when it didn't work", async () => {
    instead["POST /me/shared-examples"] = () => refuse(422, "invalid_input", { fields: ["note"] });
    open("junior", MAIL);
    await press("Share as an example");
    const note = (await dialog()).getByLabelText(/^Why this one/);
    await userEvent.type(note, "Too long");
    await press("Share with my manager");
    await waitFor(() => expect(note).toHaveAccessibleDescription(/up to 1,000 characters/));
    expect(note).toHaveValue("Too long");
    instead["POST /me/shared-examples"] = () => refuse(409, "text_cleared");
    await press("Share with my manager");
    expect(await screen.findByRole("alert")).toHaveTextContent(
      /text of this work has been deleted/,
    );
  });

  it.each([
    ["a draft", { state: "draft", submittedAt: null }],
    ["a checked email", { state: "checked", submittedAt: null }],
    ["an abandoned draft", { state: "closed", submittedAt: null }],
    ["work without its text", { state: "closed", content: null }],
  ])("isn't offered for %s", async (_, over) => {
    Object.assign(item, over);
    open("junior", MAIL);
    await screen.findByRole("heading", { level: 1 });
    expect(screen.queryByRole("button", { name: "Share as an example" })).toBeNull();
    expect(requests.map(({ path }) => path)).not.toContain("/me/shared-examples");
  });
});
