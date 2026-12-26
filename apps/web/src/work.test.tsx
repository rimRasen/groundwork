/** The junior's workspace in jsdom, against a pretend API: the list, an email, a workpaper. */
import { QueryClientProvider } from "@tanstack/react-query";
import { createBrowserHistory, createMemoryHistory, RouterProvider } from "@tanstack/react-router";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SAVE_AFTER_MS } from "./components/work/autosave";
import { followedFiles, LOOK_EVERY_MS } from "./components/work/follow-file";
import { ASK_AGAIN_MS, type CheckView, type Finding } from "./components/work/use-check";
import type { EmailContent, ItemState, WorkpaperContent } from "./components/work/work-items";
import { createApp } from "./router";

const NOW = new Date(2026, 11, 8, 10, 0);

const emailWith = (part: Partial<EmailContent> = {}): EmailContent => ({
  to: { type: "client", client: "TWB", name: "Ben Clarke" },
  subject: "Count sheets",
  body: "Dear Ben,",
  attachments: [],
  ...part,
});
const none = { initials: "", date: "" };
const sheet: WorkpaperContent = {
  header: {
    client: "Tidewater",
    period_end: "31.12.2026",
    reference: "C-2",
    title: "Bank",
    objective: "",
  },
  signoff: { preparer: { initials: "LF", date: "08.12.2026" }, reviewer: none },
  lines: [
    {
      row: 10,
      description: "Account 1",
      source: "",
      per_client: 120400.5,
      per_audit: 0,
      difference: null,
      tick: "B",
    },
  ],
  totals: { row: 12, per_client: 120400.5, per_audit: 0, difference: null, tick: "^" },
  trial_balance: { row: 13, reference: "B-1", amount: 0, tick: "T" },
  unreconciled: { row: 14, amount: -5 },
  legend: [{ row: 17, symbol: "B", meaning: "Agreed to bank" }],
  conclusion: { row: 21, text: "Cash exists." },
};

type Item = {
  id: string;
  type: "email" | "workpaper";
  content: EmailContent | WorkpaperContent | null;
  state: ItemState;
  aiAssisted: boolean;
  revision: number;
  updatedAt: string;
};
/** What the pretend API holds. Tests change it. */
let signedIn: boolean;
let items: Item[];
let instead: Record<string, () => Response>;
let requests: string[];
let lastForm: FormData | undefined;
/** Every upload, also one that was refused. */
let forms: FormData[];
/** The newest check, and what the next one will be. */
let checked: CheckView | undefined;
let nextCheck: CheckView;

const finding = (part: Partial<Finding> = {}): Finding => ({
  id: `finding ${Math.random()}`,
  threadId: "thread",
  kind: "problem",
  location: "email.body",
  span: null,
  quote: null,
  ...part,
});
const checkOf = (findings: Finding[], part: Partial<CheckView> = {}): CheckView => ({
  checkId: "check",
  revision: 1,
  trigger: "check",
  status: "done",
  startedAt: NOW.toISOString(),
  finishedAt: NOW.toISOString(),
  findings,
  threads: [],
  selfReview: null,
  lessHelp: [],
  hidden: 0,
  newVersion: null,
  ...part,
});

const item = (part: Partial<Item> = {}): Item => ({
  id: "mail",
  type: "email",
  content: emailWith(),
  state: "draft",
  aiAssisted: false,
  revision: 1,
  updatedAt: new Date(2026, 11, 8, 9, 14).toISOString(),
  ...part,
});
const paper = (part: Partial<Item> = {}) =>
  item({ id: "paper", type: "workpaper", content: sheet, ...part });
const mail = () => items[0]?.content as EmailContent;
const later = (moment: string) => new Date(Date.parse(moment) + 1).toISOString();

const json = (body: unknown, status = 200) => Response.json(body, { status });
const refuse =
  (status: number, code: string, details: object = {}) =>
  () =>
    json({ error: { code, ...details } }, status);

async function pretendApi(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const path = String(input).replace(/^\/api/, "");
  const method = init?.method ?? "GET";
  requests.push(`${method} ${path}`);
  if (init?.body instanceof FormData) forms.push(init.body);
  const other = instead[`${method} ${path}`];
  if (other) return other();
  if (path === "/auth/sign-in/email") signedIn = true;
  if (path === "/auth/sign-out") signedIn = false;
  if (path.startsWith("/auth/")) return json({});
  if (!signedIn) return refuse(401, "not_signed_in")();
  if (path === "/me") {
    const user = { id: "jo", name: "Jo", email: "jo@firm.test" };
    return json({
      user,
      organization: { id: "firm", name: "Firm" },
      role: "junior",
      textGoesTo: [],
    });
  }
  if (path === "/engagements") {
    return json({
      engagements: [
        { code: "NGL-FY26", client: "NGL", clientName: "Northgate" },
        { code: "TWB-FY26", client: "TWB", clientName: "Tidewater" },
      ],
    });
  }
  if (path === "/work-items" && method === "GET") {
    const listed = items.map(({ content, ...rest }) => ({
      ...rest,
      engagement: rest.id.startsWith("ngl") ? "NGL-FY26" : "TWB-FY26",
      title: content && ("subject" in content ? content.subject : content.header.title),
    }));
    return json({ items: listed });
  }
  if (path.endsWith("/missed-problems") && method === "GET") return json({ reports: [] });
  if (init?.body instanceof FormData) {
    lastForm = init.body;
    if (method === "POST") items = [paper(), ...items];
    return json({ id: "paper", revision: 2 }, method === "POST" ? 201 : 200);
  }
  const body = init?.body ? JSON.parse(String(init.body)) : undefined;
  const [, id, action] = /^\/work-items\/(\w+)\/(check|submit)$/.exec(path) ?? [];
  if (action) {
    if (method === "GET") return checked ? json(checked) : refuse(404, "not_checked_yet")();
    const work = items.find((one) => one.id === id);
    if (work) work.state = action === "submit" ? "submitted" : "checked";
    checked = nextCheck;
    return json(checked);
  }
  if (method === "POST") {
    items = [item({ content: body.content }), ...items];
    return json({ id: "mail" }, 201);
  }
  const found = items.find(({ id }) => path === `/work-items/${id}`);
  if (!found) return refuse(404, "work_item_not_found")();
  if (method === "DELETE") {
    items = items.filter((one) => one !== found);
    return json({ deleted: true });
  }
  if (method === "PUT") {
    if (found.state === "submitted") return refuse(409, "already_submitted")();
    if (found.updatedAt !== body.updatedAt) return refuse(409, "changed_elsewhere")();
    const updatedAt = later(found.updatedAt);
    const revision = found.revision + (found.state === "checked" ? 1 : 0);
    Object.assign(found, body, { state: "draft", revision, updatedAt });
    return json({ revision, updatedAt });
  }
  const submittedAt = found.state === "submitted" ? found.updatedAt : null;
  return json({
    ...found,
    submittedAt,
    engagement: { code: "TWB-FY26", client: "TWB" },
  });
}

function open(path: string, history = createMemoryHistory({ initialEntries: [path] })) {
  const { router, queryClient } = createApp(history);
  const { unmount } = render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return { router, unmount };
}
const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
const button = (name: string) => screen.findByRole("button", { name });
const heading = (name: string) => screen.findByRole("heading", { level: 1, name });
const body = () => screen.findByLabelText("Message");
const write = async (text: string) => fireEvent.change(await body(), { target: { value: text } });
const wait = (ms = SAVE_AFTER_MS) => act(() => vi.advanceTimersByTimeAsync(ms));

beforeEach(() => {
  // The clock only moves when a test or a waiting `findBy` moves it.
  vi.useFakeTimers({ now: NOW });
  vi.stubGlobal("jest", { advanceTimersByTime: vi.advanceTimersByTime });
  signedIn = true;
  items = [];
  instead = {};
  requests = [];
  lastForm = undefined;
  forms = [];
  checked = undefined;
  nextCheck = checkOf([]);
  sessionStorage.clear();
  vi.stubGlobal("fetch", vi.fn(pretendApi));
  vi.stubGlobal("scrollTo", vi.fn());
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("my work", () => {
  it("lists every item with its state and when it last changed", async () => {
    items = [
      item(),
      paper({ state: "checked", updatedAt: new Date(2026, 11, 7, 16, 40).toISOString() }),
      item({
        id: "c",
        content: emailWith({ subject: "" }),
        state: "submitted",
        updatedAt: new Date(2026, 11, 4).toISOString(),
      }),
      item({
        id: "d",
        content: null,
        state: "closed",
        updatedAt: new Date(2025, 11, 4).toISOString(),
      }),
    ];
    open("/work");
    const rows = (await screen.findAllByRole("row")).slice(1).map((row) => row.textContent);
    expect(rows).toEqual([
      "Count sheetsEmailTWB-FY26DraftToday, 09:14",
      "BankWorkpaperTWB-FY26CheckedYesterday, 16:40",
      "No subject yetEmailTWB-FY26Submitted4 December",
      "Text deletedEmailTWB-FY26Closed4 December 2025",
    ]);
  });

  it("says so when there is no work yet, or when it can't be read", async () => {
    instead["GET /work-items"] = refuse(500, "internal_error");
    open("/work");
    expect(await screen.findByRole("alert")).toHaveTextContent("Something went wrong");
    instead = {};
    await user.click(await button("Try again"));
    expect(await screen.findByText(/no work here yet/)).toBeVisible();
    // Nobody has told a new junior what this place is for.
    expect(screen.getByText(/checks it against your firm's standards/)).toBeVisible();
  });

  it("starts an email to the client of the chosen engagement", async () => {
    const { router } = open("/work");
    await user.click(await button("Write an email"));
    await user.selectOptions(await screen.findByLabelText("Engagement"), "TWB-FY26 · Tidewater");
    await user.click(await button("Start writing"));
    await heading("No subject yet");
    expect(router.state.location.pathname).toBe("/work/mail");
    expect(mail()).toEqual(
      emailWith({ to: { type: "client", client: "TWB", name: "" }, subject: "", body: "" }),
    );
    expect(await screen.findByLabelText("To")).toHaveDisplayValue("Someone at Tidewater");
  });
});

describe("finding something in a long list", () => {
  const many = () => [
    ...Array.from({ length: 9 }, (_, i) => item({ id: `m${i}`, state: "checked" })),
    item({ id: "ngl1", content: emailWith({ subject: "Freight invoices" }) }),
    item({ id: "ngl2", state: "submitted", content: emailWith({ subject: "Fuel cards" }) }),
    item({ id: "mail", state: "submitted", content: emailWith({ subject: "Oven invoices" }) }),
    item({ id: "old", state: "closed", content: null }),
  ];
  const titles = () =>
    screen.queryAllByRole("rowheader").map((row) => within(row).getByRole("link").textContent);
  const search = () => screen.findByRole("searchbox", { name: "Search" });

  it("isn't offered while the list is short", async () => {
    items = many().slice(0, 10);
    open("/work");
    await screen.findAllByRole("row");
    expect(screen.queryByRole("searchbox")).toBeNull();
    expect(screen.queryByLabelText("State")).toBeNull();
  });

  it("goes by words of the title, state and engagement, together", async () => {
    items = many();
    open("/work");
    await user.type(await search(), "INVOICES");
    expect(titles()).toEqual(["Freight invoices", "Oven invoices"]);
    expect(screen.getByText("2 of 13 shown.")).toBeVisible();
    await user.selectOptions(screen.getByLabelText("State"), "Submitted");
    expect(titles()).toEqual(["Oven invoices"]);
    await user.selectOptions(screen.getByLabelText("Engagement"), "NGL-FY26 · Northgate");
    expect(titles()).toEqual([]);
    expect(screen.getByText(/Nothing here matches\.$/)).toBeVisible();
    await user.click(await button("Show everything"));
    expect(titles()).toHaveLength(13);
    expect(await search()).toHaveValue("");
    expect(await search()).toHaveFocus();
    // Every word counts, in any order, also those of the engagement and its client.
    await user.type(await search(), "northgate fuel");
    expect(titles()).toEqual(["Fuel cards"]);
  });

  it("keeps the choice on the way to a piece of work and back, if it still makes sense", async () => {
    items = many();
    const { router, unmount } = open("/work");
    await user.type(await search(), "invoices");
    await user.selectOptions(screen.getByLabelText("State"), "Submitted");
    await user.click(screen.getByRole("link", { name: "Oven invoices" }));
    await heading("Oven invoices");
    await user.click(screen.getByRole("link", { name: "Back to my work" }));
    await heading("My work");
    expect(await search()).toHaveValue("invoices");
    expect(screen.getByLabelText("State")).toHaveDisplayValue("Submitted");
    expect(titles()).toEqual(["Oven invoices"]);
    // It can name a client, so it isn't in the address.
    expect(router.state.location.href).toBe("/work");
    unmount();
    // Something that another version of the app left there is as good as nothing.
    for (const key of Object.keys(sessionStorage)) sessionStorage.setItem(key, '{"state":"x"}');
    open("/work");
    await search();
    expect(titles()).toHaveLength(13);
  });

  it("isn't narrowed by an old choice once the list is short", async () => {
    items = many();
    const { unmount } = open("/work");
    await user.type(await search(), "nothing like it");
    unmount();
    items = many().slice(0, 3);
    open("/work");
    await screen.findAllByRole("row");
    expect(titles()).toHaveLength(3);
  });
});

describe("a draft started by mistake", () => {
  const remove = "Delete this draft";
  const confirm = async () => {
    await user.click(await button(remove));
    const dialog = await screen.findByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: remove }));
  };

  it("can be deleted, with text that isn't saved yet", async () => {
    items = [item(), paper()];
    const { router } = open("/work/mail");
    await write("Never mind");
    expect(sessionStorage).toHaveLength(1);
    await user.click(await button(remove));
    expect(await screen.findByRole("dialog")).toHaveTextContent(/“Count sheets” .* bring it back/);
    await user.keyboard("{Escape}");
    expect(requests).not.toContain("DELETE /work-items/mail");
    await confirm();
    await heading("My work");
    expect(router.state.location.pathname).toBe("/work");
    expect(screen.queryByText("Count sheets")).toBeNull();
    expect(screen.getByText("Bank")).toBeVisible();
    // No question about unsaved text, and nothing of it is left.
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(sessionStorage).toHaveLength(0);
    await wait(60_000);
    expect(requests.filter((one) => one.startsWith("PUT")).length).toBeLessThanOrEqual(1);
  });

  it("can be a workpaper, and may be gone already", async () => {
    items = [paper()];
    open("/work/paper");
    await button(remove);
    items = [];
    await confirm();
    await heading("My work");
  });

  it("stays, with its text, when that is refused", async () => {
    items = [item()];
    open("/work/mail");
    await write("Keep me");
    instead["DELETE /work-items/mail"] = refuse(409, "checked_work_stays");
    await confirm();
    expect(await screen.findByRole("alert")).toHaveTextContent(/was checked/);
    await user.keyboard("{Escape}");
    await wait();
    expect(mail().body).toBe("Keep me");
  });

  it.each([
    { state: "draft", revision: 2 },
    { state: "checked", revision: 1 },
    { state: "submitted", revision: 1 },
  ] as const)("isn't offered for $state work, version $revision", async (part) => {
    items = [item(part)];
    checked = checkOf([]);
    open("/work/mail");
    await screen.findByRole("region", { name: "Mentor" }).catch(() => {});
    await heading("Count sheets");
    expect(screen.queryByRole("button", { name: remove })).toBeNull();
  });
});

describe("the composer", () => {
  it("saves every field by itself", async () => {
    items = [item()];
    open("/work/mail");
    await user.selectOptions(await screen.findByLabelText("To"), "A colleague");
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Maya" } });
    fireEvent.change(screen.getByLabelText("Subject"), { target: { value: "New subject" } });
    await write("Hello Maya");
    const attachments = screen.getByLabelText("Attachments, one file name per line");
    fireEvent.change(attachments, { target: { value: "a.pdf\n\n b.xlsx " } });
    expect(attachments).toHaveValue("a.pdf\n\n b.xlsx ");
    await user.click(screen.getByLabelText(/Another AI tool/));
    expect(screen.getByText("Not saved yet")).toBeVisible();
    await wait();
    expect(screen.getByText("Saved")).toBeVisible();
    expect(mail()).toEqual({
      to: { type: "internal", name: "Maya" },
      subject: "New subject",
      body: "Hello Maya",
      attachments: ["a.pdf", "b.xlsx"],
    });
    expect(items[0]?.aiAssisted).toBe(true);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("New subject");
    expect(attachments).toHaveValue("a.pdf\n\n b.xlsx ");
  });

  it("doesn't move the focus away while the subject is typed", async () => {
    items = [item()];
    open("/work/mail");
    const subject = await screen.findByLabelText("Subject");
    await user.type(subject, "!!");
    expect(subject).toHaveFocus();
    expect(subject).toHaveValue("Count sheets!!");
  });

  it("says that a save failed, keeps the text, and tries again when asked", async () => {
    items = [item()];
    open("/work/mail");
    instead["PUT /work-items/mail"] = () => {
      throw new TypeError("Failed to fetch");
    };
    await write("Written offline");
    await wait();
    expect(screen.getByRole("alert")).toHaveTextContent("Your latest changes aren't saved.");
    expect(screen.getByText("Not saved")).toBeVisible();
    expect(await body()).toHaveValue("Written offline");
    instead = {};
    await user.click(await button("Try now"));
    await wait(0);
    expect(screen.queryByRole("alert")).toBeNull();
    expect(mail().body).toBe("Written offline");
  });

  it("names the field that the API refuses", async () => {
    items = [item()];
    open("/work/mail");
    instead["PUT /work-items/mail"] = refuse(422, "invalid_input", {
      fields: ["content.body", "content.attachments.0"],
    });
    await write("x".repeat(20_001));
    await wait();
    expect(await body()).toHaveAccessibleDescription("Use up to 20,000 characters.");
    expect(await body()).toHaveValue("x".repeat(20_001));
    expect(screen.getByLabelText(/^Attachments/)).toHaveAccessibleDescription(/up to 20 names/);
    expect(screen.getByLabelText("Subject")).toBeValid();
  });

  it("brings unsaved text back after the session ended and the junior signed in", async () => {
    items = [item()];
    const { router } = open("/work/mail");
    await body();
    signedIn = false;
    await write("Typed after the end");
    await wait();
    expect(screen.getByRole("alert")).toHaveTextContent("Your session has ended");
    await user.click(await button("Sign in"));
    expect(await screen.findByLabelText("Password")).toBeVisible();
    expect(router.state.location.search).toEqual({ redirect: "/work/mail", ended: true });
    await user.type(screen.getByLabelText("Email"), "jo@firm.test");
    await user.type(screen.getByLabelText("Password"), "right-password{Enter}");
    expect(await body()).toHaveValue("Typed after the end");
    expect(screen.getByRole("status")).toHaveTextContent("Here is your text");
    await wait();
    expect(mail().body).toBe("Typed after the end");
  });

  it("lets the junior choose when another tab saved something else", async () => {
    items = [item()];
    open("/work/mail");
    await body();
    const updatedAt = later(item().updatedAt);
    items = [item({ content: emailWith({ body: "From the other tab" }), updatedAt })];
    await write("From this tab");
    await wait();
    expect(screen.getByRole("alert")).toHaveTextContent("changed somewhere else");
    expect(screen.getByText("From the other tab")).toBeInTheDocument();
    expect(mail().body).toBe("From the other tab");
    await user.click(await button("Keep what I have here"));
    await wait(0);
    expect(mail().body).toBe("From this tab");
    expect(screen.getByText("Saved")).toHaveFocus();
  });

  it("saves before it moves to another page, and the text is there on return", async () => {
    items = [item()];
    const { router } = open("/work/mail");
    await write("Just typed");
    await user.click(screen.getByRole("link", { name: "Back to my work" }));
    await heading("My work");
    expect(mail().body).toBe("Just typed");
    await user.click(await screen.findByRole("link", { name: "Count sheets" }));
    expect(await body()).toHaveValue("Just typed");
    expect(router.state.location.pathname).toBe("/work/mail");
  });

  it.each([
    ["moving to another page", () => screen.findByRole("link", { name: "Reports" })],
    ["signing out", () => button("Sign out")],
  ])("asks before %s when the text can't be saved", async (_, way) => {
    items = [item()];
    const { router } = open("/work/mail");
    instead["PUT /work-items/mail"] = refuse(500, "internal_error");
    await write("Not saved");
    await user.click(await way());
    const dialog = within(await screen.findByRole("dialog"));
    expect(requests).not.toContain("POST /auth/sign-out");
    await user.click(dialog.getByRole("button", { name: "Stay here" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(await body()).toHaveValue("Not saved");
    expect(router.state.location.pathname).toBe("/work/mail");

    await user.click(await way());
    await user.click(await button("Leave without saving"));
    await waitFor(() => expect(router.state.location.pathname).not.toBe("/work/mail"));
    expect(sessionStorage).toHaveLength(0);
  });

  it("has the browser ask before it closes a page with unsaved text", async () => {
    items = [item()];
    // Only the browser's own history has a page to close.
    window.history.replaceState({}, "", "/work/mail");
    const history = createBrowserHistory();
    open("/work/mail", history);
    await body();
    const closing = () => {
      const event = new Event("beforeunload", { cancelable: true });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    };
    expect(closing()).toBe(false);
    await write("Not saved yet");
    expect(closing()).toBe(true);
    await wait();
    expect(closing()).toBe(false);
    history.destroy();
  });

  it("shows a submitted email as text that can't be changed", async () => {
    items = [item({ state: "submitted" })];
    open("/work/mail");
    expect(await screen.findByText(/^Submitted 8 December/)).toBeVisible();
    expect(screen.getByText("Dear Ben,")).toBeVisible();
    expect(await screen.findByText("Ben Clarke, Tidewater")).toBeVisible();
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.queryByRole("button", { name: "Submit" })).toBeNull();
  });

  it("still shows unsaved text when the email was submitted elsewhere", async () => {
    items = [item()];
    open("/work/mail");
    await body();
    items = [item({ state: "submitted" })];
    await write("Too late");
    await wait();
    expect(screen.getByRole("alert")).toHaveTextContent("submitted or closed somewhere else");
    expect(screen.getByText("Too late")).toBeVisible();
    await user.click(await button("Delete my unsaved text"));
    expect(screen.queryByText("Too late")).toBeNull();
    expect(screen.getByText("Dear Ben,")).toBeVisible();
  });

  it("can be checked and submitted, and leaves room for the mentor", async () => {
    items = [item()];
    open("/work/mail");
    expect(await button("Check my work")).toBeEnabled();
    expect(await button("Submit")).toBeEnabled();
    // Nobody checked it yet, so there is nothing to ask for.
    expect(requests).not.toContain("GET /work-items/mail/check");
    expect(screen.getByRole("complementary", { name: "Mentor" })).toBeVisible();
  });

  it("says so when the work isn't there, or its text has been deleted", async () => {
    const { unmount } = open("/work/nothing");
    await heading("This work isn't here");
    unmount();
    items = [item({ content: null, state: "closed" })];
    open("/work/mail");
    await heading("Text deleted");
    expect(screen.queryByRole("button", { name: "Submit" })).toBeNull();
  });
});

describe("a workpaper", () => {
  const file = (size = 10) => new File(["x".repeat(size)], "wp.xlsx");
  const choose = async (chosen = file()) =>
    user.upload(await screen.findByLabelText(/^File/), chosen);

  it("is uploaded for an engagement and shown", async () => {
    const { router } = open("/work");
    await user.click(await button("Upload a workpaper"));
    await user.selectOptions(await screen.findByLabelText("Engagement"), "TWB-FY26 · Tidewater");
    await choose();
    await user.click(screen.getByLabelText(/Another AI tool/));
    await user.click(await button("Upload"));
    await heading("C-2 Bank");
    expect(router.state.location.pathname).toBe("/work/paper");
    expect(lastForm?.get("engagement")).toBe("TWB-FY26");
    expect(lastForm?.get("aiAssisted")).toBe("true");
    expect(lastForm?.get("file")).toMatchObject({ name: "wp.xlsx" });
  });

  it("offers the empty template where a file is asked for", async () => {
    const offered = async () => {
      const link = await screen.findByRole("link", { name: /empty workpaper template/ });
      expect(link).toHaveAttribute("href", "/workpaper-template.xlsx");
      expect(link).toHaveAttribute("download");
    };
    const { unmount } = open("/work");
    await user.click(await button("Upload a workpaper"));
    await offered();
    unmount();
    items = [paper()];
    open("/work/paper");
    await user.click(await button("Upload a new version"));
    await offered();
  });

  it("names every cell that doesn't fit the template", async () => {
    open("/work");
    await user.click(await button("Upload a workpaper"));
    await choose();
    instead["POST /work-items/workpaper"] = refuse(422, "not_the_template", {
      issues: [
        { cell: "A1", problem: "label_expected", expected: "Client" },
        { cell: "C10", problem: "number_expected" },
        { problem: "section_missing", expected: "Conclusion" },
        { problem: "sheet_missing", expected: "WP" },
        { cell: "A10", problem: "no_lines" },
        { problem: "text_too_long" },
        { cell: "B2", problem: "something_new" },
      ],
    });
    await user.click(await button("Upload"));
    const alert = await screen.findByRole("alert");
    expect(
      within(alert)
        .getAllByRole("listitem")
        .map((li) => li.textContent),
    ).toEqual([
      "A1 should say “Client”.",
      "C10 should be a number.",
      expect.stringContaining("The section “Conclusion” is missing."),
      "There should be a sheet named “WP”.",
      "A10 should be the first line of the table. The table has no lines.",
      "A cell has too much text. Use up to 5,000 characters.",
      "Something in B2 doesn't fit the template.",
    ]);
    const field = screen.getByLabelText(/^File/);
    expect(field).toHaveFocus();
    expect(field).toHaveAccessibleDescription(/A1 should say/);
  });

  it.each([
    [413, "file_too_large", /too large/],
    [422, "not_an_xlsx_file", /isn't an Excel file/],
    [500, "internal_error", /Something went wrong/],
  ])("explains a refusal: %i %s", async (status, code, text) => {
    open("/work");
    await user.click(await button("Upload a workpaper"));
    await choose();
    instead["POST /work-items/workpaper"] = refuse(status, code);
    await user.click(await button("Upload"));
    expect(await screen.findByRole("alert")).toHaveTextContent(text);
  });

  it("doesn't send a file that is too large, or that changed after it was chosen", async () => {
    open("/work");
    await user.click(await button("Upload a workpaper"));
    await choose(file(2 * 1024 * 1024 + 1));
    await user.click(await button("Upload"));
    expect(await screen.findByRole("alert")).toHaveTextContent("too large");
    const changed = file();
    changed.arrayBuffer = () => Promise.reject(new DOMException("", "NotReadableError"));
    await choose(changed);
    // The refusal was about the other file.
    expect(screen.queryByRole("alert")).toBeNull();
    await user.click(await button("Upload"));
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("couldn't read"));
    expect(requests).not.toContain("POST /work-items/workpaper");
  });

  it("shows every cell at its address, also empty ones", async () => {
    items = [paper()];
    open("/work/paper");
    const table = await screen.findByRole("table", { name: "The workpaper, read-only" });
    const cell = (address: string) => table.querySelector(`[data-cell="${address}"]`)?.textContent;
    const cells = ["B1", "B3", "B6", "C6", "C7", "E9", "A10", "B10", "C10", "D10", "E10", "F10"];
    expect(cells.map(cell)).toEqual([
      "Tidewater",
      "C-2",
      "LF",
      "08.12.2026",
      "",
      "Difference",
      "Account 1",
      "",
      "120,400.5",
      "0",
      "",
      "B",
    ]);
    expect(["C12", "D13", "D14", "B17", "A21"].map(cell)).toEqual([
      "120,400.5",
      "0",
      "-5",
      "Agreed to bank",
      "Cash exists.",
    ]);
    expect(within(table).queryByRole("textbox")).toBeNull();
  });

  it("is replaced by a new version until it is submitted", async () => {
    items = [paper()];
    const { unmount } = open("/work/paper");
    await user.click(await button("Upload a new version"));
    await choose();
    items = [paper({ content: { ...sheet, header: { ...sheet.header, title: "Bank, fixed" } } })];
    await user.click(await button("Upload"));
    await heading("C-2 Bank, fixed");
    await waitFor(() => expect(screen.getByText("This is the new version.")).toHaveFocus());
    expect(requests).toContain("PUT /work-items/paper/workpaper");
    unmount();
    items = [paper({ state: "submitted" })];
    open("/work/paper");
    await heading("C-2 Bank");
    expect(screen.queryByRole("button", { name: "Upload a new version" })).toBeNull();
  });
});

describe("a new version with another reference", () => {
  const references = { now: "C-2", uploaded: "E-1" };
  const PUT = "PUT /work-items/paper/workpaper";
  const upload = async () => {
    items = [paper()];
    instead[PUT] = refuse(409, "other_reference", { references });
    open("/work/paper");
    await user.click(await button("Upload a new version"));
    await user.upload(await screen.findByLabelText(/^File/), new File(["x"], "e1.xlsx"));
    await user.click(await button("Upload"));
    expect(await screen.findByRole("alert")).toHaveTextContent(/says E-1, but this work is C-2/);
  };

  it("replaces the old one only after the junior said so", async () => {
    await upload();
    expect(lastForm).toBeUndefined();
    instead = {};
    await user.click(await button("Replace it anyway"));
    await waitFor(() => expect(screen.getByText("This is the new version.")).toHaveFocus());
    expect(lastForm?.get("evenIfOtherReference")).toBe("true");
  });

  it("asks again about another file, and changes nothing when cancelled", async () => {
    await upload();
    await user.upload(await screen.findByLabelText(/^File/), new File(["y"], "c2.xlsx"));
    expect(screen.queryByRole("button", { name: "Replace it anyway" })).toBeNull();
    instead = {};
    await user.click(await button("Upload"));
    await waitFor(() => expect(lastForm).toBeDefined());
    expect(lastForm?.has("evenIfOtherReference")).toBe(false);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

    await user.click(await button("Upload a new version"));
    expect(await button("Upload")).toBeDisabled();
    await user.click(await button("Cancel"));
    expect(requests.filter((one) => one === PUT)).toHaveLength(2);
  });
});

describe("following the file of a workpaper", () => {
  const PUT = "PUT /work-items/paper/workpaper";
  const whole = (text: string) => `PK\x03\x04${text}PK\x05\x06${"\0".repeat(18)}`;
  let saved: File;
  let clock = 0;
  const save = (text: string) => {
    saved = new File([whole(text)], "c2.xlsx", { lastModified: ++clock });
  };
  const line = () => screen.findByText(/^Groundwork follows c2\.xlsx/);
  const puts = () => requests.filter((one) => one === PUT).length;
  /** The next version that the pretend API stores. */
  const arrives = (title: string, part: Partial<Item> = {}) => {
    instead[PUT] = () => {
      const updatedAt = later(items[0]?.updatedAt ?? "");
      const content = { ...sheet, header: { ...sheet.header, title } };
      items = [paper({ content, updatedAt, ...part })];
      return json({ revision: items[0]?.revision, updatedAt });
    };
  };
  const look = () => wait(LOOK_EVERY_MS);

  /** Uploads a version from a file that was dropped on the field, and follows it. */
  async function follow(part: Partial<Item> = {}) {
    items = [paper(part)];
    save("one");
    const opened = open("/work/paper");
    await user.click(await button("Upload a new version"));
    await user.click(await screen.findByLabelText(/^Follow this file/));
    const field = screen.getByLabelText(/^File/);
    const handle = { kind: "file", name: "c2.xlsx", getFile: async () => saved };
    fireEvent.drop(field, {
      dataTransfer: { items: [{ getAsFileSystemHandle: async () => handle }] },
    });
    await act(async () => fireEvent.change(field, { target: { files: [saved] } }));
    arrives("Bank", part);
    await user.click(await button("Upload"));
    await line();
    await waitFor(() => expect(screen.getByText("This is the new version.")).toHaveFocus());
    expect(puts()).toBe(1);
    return opened;
  }
  beforeEach(() => vi.stubGlobal("showOpenFilePicker", vi.fn()));
  afterEach(() => followedFiles.forgetAll());

  it("is offered only where the browser can do it", async () => {
    vi.stubGlobal("showOpenFilePicker", undefined);
    items = [paper()];
    open("/work/paper");
    await user.click(await button("Upload a new version"));
    await screen.findByLabelText(/^File/);
    expect(screen.queryByText(/[Ff]ollow/)).toBeNull();
  });

  it("isn't done unless the junior asks for it", async () => {
    items = [paper()];
    open("/work/paper");
    await user.click(await button("Upload a new version"));
    expect(await screen.findByLabelText(/^Follow this file/)).not.toBeChecked();
    await user.upload(screen.getByLabelText(/^File/), new File(["x"], "c2.xlsx"));
    await user.click(await button("Upload"));
    await screen.findByText("This is the new version.");
    expect(screen.queryByText(/[Ff]ollow/)).toBeNull();
    expect(window).toHaveProperty("showOpenFilePicker");
    expect(
      vi.mocked((window as never as { showOpenFilePicker: () => void }).showOpenFilePicker),
    ).not.toHaveBeenCalled();
  });

  it("says where the text goes, as everywhere else", async () => {
    instead["GET /me"] = () =>
      json({
        ...{ user: { id: "jo", name: "Jo", email: "jo@firm.test" }, role: "junior" },
        ...{ organization: { id: "firm", name: "Firm" }, textGoesTo: ["Google"] },
      });
    items = [paper()];
    open("/work/paper");
    await user.click(await button("Upload a new version"));
    const dialog = within(await screen.findByRole("dialog"));
    expect(dialog.queryByText(/AI service/)).toBeNull();
    await user.click(dialog.getByLabelText(/^Follow this file/));
    expect(dialog.getByText(/AI service of Google reads it only when you check/)).toBeVisible();
  });

  it("shows each save, says when it came, and checks nothing", async () => {
    await follow();
    expect(await line()).toHaveTextContent(/Last version taken: Today, 10:0\d\.$/);
    expect(screen.getByText(/^Read-only: .* save it\. Nothing is checked until/)).toBeVisible();
    arrives("Bank, fixed");
    save("two");
    await look();
    await heading("C-2 Bank, fixed");
    expect(puts()).toBe(2);
    // The version that the upload made: this one follows on it.
    expect(forms[1]?.get("updatedAt")).toBe(new Date(2026, 11, 8, 9, 14, 0, 1).toISOString());
    expect(requests.some((one) => /POST .*(check|submit)/.test(one))).toBe(false);
  });

  it("keeps half a reply, and waits while it is being typed", async () => {
    const thread = {
      ...{ id: "thread", state: "open", level: 0, nextLevel: 1, kind: "problem", outcome: null },
      ...{ messages: [], places: [], section: null, rule: null, dispute: null, pending: false },
      ...{ heldBack: null, exampleFirst: false },
    } as unknown as CheckView["threads"][number];
    checked = checkOf([finding({ location: "workpaper", span: null })], { threads: [thread] });
    await follow({ state: "checked" });
    const reply = await screen.findByLabelText("Your reply");
    await user.type(reply, "Because the");
    arrives("Bank, fixed", { state: "draft", revision: 2 });
    save("two");
    await look();
    expect(await screen.findByText(/^You saved a newer version\. It comes in/)).toBeVisible();
    expect(puts()).toBe(1);
    act(() => reply.blur());
    await look();
    await heading("C-2 Bank, fixed");
    expect(screen.getByLabelText("Your reply")).toHaveValue("Because the");
  });

  it("waits while a dialog is open, and submits nothing the junior hasn't seen", async () => {
    await follow();
    await user.click(await button("Submit"));
    const dialog = await screen.findByRole("dialog");
    arrives("Bank, fixed");
    save("two");
    await look();
    expect(puts()).toBe(1);
    await user.click(within(dialog).getByRole("button", { name: "Submit" }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      /Close this window to let it in/,
    );
    expect(requests).not.toContain("POST /work-items/paper/submit");
    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    await look();
    await heading("C-2 Bank, fixed");
  });

  it.each([
    ["keeps the focus on a mark that stays, also in another row", "B10", "B11"],
    ["puts the focus on its own line when the mark is gone", "C12", null],
  ])("%s", async (_, cell, now) => {
    checked = checkOf([
      finding({ id: "source", location: "wp.lines", span: { cells: ["B10"] } }),
      finding({ id: "total", location: "wp.totals", span: { cells: ["C12"] } }),
    ]);
    await follow({ state: "checked" });
    const at = (name: string) => document.querySelector<HTMLElement>(`[data-cell="${name}"]`);
    await waitFor(() => expect(at(cell)).toHaveAttribute("data-kind"));
    act(() => at(cell)?.focus());
    expect(at(cell)).toHaveFocus();
    const [first] = sheet.lines as [WorkpaperContent["lines"][number]];
    const lines = [
      { ...first, description: "Deposit" },
      { ...first, row: 11 },
    ];
    const header = { ...sheet.header, title: "Bank, fixed" };
    arrives("", { content: { ...sheet, header, lines }, state: "draft", revision: 2 });
    const store = instead[PUT] as () => Response;
    instead[PUT] = () => {
      const answer = store();
      const updatedAt = items[0]?.updatedAt ?? "";
      const stillThere = [{ findingId: "source", cells: ["B11"] }];
      checked = { ...(checked as CheckView), newVersion: { updatedAt, stillThere } };
      return answer;
    };
    save("two");
    await look();
    await heading("C-2 Bank, fixed");
    await wait(50);
    if (now) expect(at(now)).toHaveFocus();
    else expect(document.activeElement).toHaveAttribute("data-follow");
  });

  it("checks the newest save, not the one before", async () => {
    await follow();
    arrives("Bank, fixed");
    save("two");
    await user.click(await button("Check my work"));
    await heading("C-2 Bank, fixed");
    await waitFor(() => expect(requests).toContain("POST /work-items/paper/check"));
    expect(requests.indexOf("POST /work-items/paper/check")).toBeGreaterThan(
      requests.lastIndexOf(PUT),
    );
  });

  it("says in one line what is wrong with a save, and what stays", async () => {
    await follow();
    instead[PUT] = refuse(422, "not_the_template", {
      issues: [{ cell: "C10", problem: "number_expected" }],
    });
    save("broken");
    await look();
    expect(
      await screen.findByText(/^Your last save wasn't taken: C10 should be a number\. The version/),
    ).toBeVisible();
    await user.click(await button("Check my work"));
    expect(await screen.findByRole("alert")).toHaveTextContent(/Your last save isn't here/);
    expect(requests).not.toContain("POST /work-items/paper/check");
    await user.click(await button("Stop following"));
    expect(screen.getByText("Groundwork doesn't follow c2.xlsx any more.")).toBeVisible();
    await user.click(await button("Check my work"));
    await waitFor(() => expect(requests).toContain("POST /work-items/paper/check"));
  });

  it("asks before a sheet with another reference replaces this one", async () => {
    await follow();
    instead[PUT] = refuse(409, "other_reference", { references: { now: "C-2", uploaded: "E-1" } });
    save("other");
    await look();
    expect(await screen.findByText(/^The file now says E-1, but this work is C-2/)).toBeVisible();
    arrives("Payables");
    await user.click(await button("Replace it anyway"));
    await heading("C-2 Payables");
    expect(forms.map((form) => form.get("evenIfOtherReference"))).toEqual([null, null, "true"]);
  });

  it("stops when the work was changed elsewhere, and shows what is stored", async () => {
    await follow();
    instead[PUT] = refuse(409, "changed_elsewhere");
    const updatedAt = new Date(2026, 11, 8, 11).toISOString();
    items = [
      paper({ updatedAt, content: { ...sheet, header: { ...sheet.header, title: "Other" } } }),
    ];
    save("two");
    await look();
    await heading("C-2 Other");
    expect(screen.getByText(/changed somewhere else, for example in another tab/)).toBeVisible();
    save("three");
    await look();
    expect(puts()).toBe(2);
  });

  it("goes on after a visit to another page, and ends with signing out", async () => {
    const { router } = await follow();
    await act(() => router.navigate({ to: "/work" }));
    save("two");
    await look();
    expect(puts()).toBe(1);
    arrives("Bank, fixed");
    await act(() => router.navigate({ to: "/work/$id", params: { id: "paper" } }));
    await heading("C-2 Bank, fixed");
    expect(await line()).toBeVisible();
    await user.click(await button("Sign out"));
    await button("Sign in");
    expect(followedFiles.get(followedFiles.key("jo", "paper"))).toBeUndefined();
  });

  it("ends when the work is submitted", async () => {
    await follow();
    await user.click(await button("Submit"));
    const dialog = await screen.findByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: "Submit" }));
    expect(
      await screen.findByText(/any more, because this work can't be changed now/),
    ).toBeVisible();
  });
});

describe("checking and submitting", () => {
  /** The text that is read out when a check changes. */
  const result = () =>
    screen.getByRole("region", { name: "Check" }).querySelector<HTMLElement>("[aria-live]");
  const press = async (name = "Check my work") => user.click(await button(name));
  const confirm = async () => {
    const dialog = within(await screen.findByRole("dialog"));
    await user.click(dialog.getByRole("button", { name: "Submit" }));
  };
  const POST_CHECK = "POST /work-items/mail/check";
  const POST_SUBMIT = "POST /work-items/mail/submit";

  it("saves the newest text first, then checks it, and says what came out", async () => {
    items = [item()];
    nextCheck = checkOf([finding(), finding({ kind: "question" }), finding()]);
    open("/work/mail");
    await write("Just typed");
    await press();
    await wait(0);
    expect(mail().body).toBe("Just typed");
    expect(requests.indexOf("PUT /work-items/mail")).toBeLessThan(requests.indexOf(POST_CHECK));
    expect(result()).toHaveTextContent("Your email has been checked. There are 3 things");
    expect(result()).toHaveTextContent("1 of them has a question mark");
    expect(screen.getByText("Checked")).toBeVisible();
  });

  it("shows the result before it asks whether something was missed", async () => {
    items = [item({ state: "checked" }), paper({ state: "checked" })];
    checked = checkOf([finding()]);
    for (const path of ["/work/mail", "/work/paper"]) {
      const { unmount } = open(path);
      const title = await screen.findByRole("heading", { name: "Did Groundwork miss something?" });
      expect(result()?.compareDocumentPosition(title)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
      unmount();
    }
  });

  it("says that there is nothing only when the whole check worked", async () => {
    items = [item()];
    open("/work/mail");
    await press();
    await wait(0);
    expect(result()).toHaveTextContent("There is nothing to look at again.");
    nextCheck = checkOf([], { status: "failed" });
    await press();
    await wait(0);
    expect(result()).toHaveTextContent("Part of the check of your email didn't work");
    expect(result()).not.toHaveTextContent("nothing");
  });

  it("shows the first results while the rest is still read, and asks until it is done", async () => {
    items = [item()];
    nextCheck = checkOf([finding()], { status: "running", finishedAt: null });
    open("/work/mail");
    await press();
    await wait(0);
    expect(result()).toHaveTextContent("Still reading your email.");
    expect(result()).toHaveTextContent("There is 1 thing to look at again.");
    const asked = () => requests.filter((one) => one === "GET /work-items/mail/check").length;
    await wait(ASK_AGAIN_MS * 2);
    expect(asked()).toBe(2);
    checked = checkOf([finding(), finding()]);
    await wait(ASK_AGAIN_MS);
    await waitFor(() => expect(result()).toHaveTextContent("checked. There are 2 things"));
    await wait(ASK_AGAIN_MS * 5);
    expect(asked()).toBe(3);
  });

  it("goes on with a check that was running when the page was left", async () => {
    items = [item({ state: "checked" })];
    checked = checkOf([], { status: "running", finishedAt: null });
    open("/work/mail");
    await body();
    await waitFor(() => expect(result()).toHaveTextContent("Still reading"));
    checked = checkOf([finding()]);
    await wait(ASK_AGAIN_MS);
    await waitFor(() => expect(result()).toHaveTextContent("There is 1 thing"));
  });

  it.each(["check", "submit"])("does nothing when the text can't be saved: %s", async (action) => {
    items = [item()];
    open("/work/mail");
    instead["PUT /work-items/mail"] = refuse(500, "internal_error");
    await write("Not saved");
    if (action === "check") await press();
    else {
      await press("Submit");
      await confirm();
    }
    await waitFor(() => expect(screen.getByText(/nothing was checked or submitted/)).toBeVisible());
    expect(requests).not.toContain(POST_CHECK);
    expect(requests).not.toContain(POST_SUBMIT);

    if (action === "submit") await user.click(await button("Cancel"));
    instead = {};
    await user.click(await button("Try now"));
    await waitFor(() => expect(screen.queryByText(/nothing was checked/)).toBeNull());
  });

  it.each(["check", "submit"])("does nothing while there are two versions: %s", async (action) => {
    items = [item()];
    open("/work/mail");
    await body();
    const other = emailWith({ body: "From the other tab" });
    items = [item({ content: other, updatedAt: later(item().updatedAt) })];
    await write("From this tab");
    if (action === "check") await press();
    else {
      await press("Submit");
      await confirm();
    }
    await waitFor(() => expect(screen.getByText(/nothing was checked or submitted/)).toBeVisible());
    expect(requests).not.toContain(POST_CHECK);
    expect(requests).not.toContain(POST_SUBMIT);
    expect(items[0]?.state).toBe("draft");
  });

  it("doesn't submit a text from another tab that nobody has seen here", async () => {
    items = [item()];
    open("/work/mail");
    await body();
    const other = emailWith({ body: "From the other tab" });
    items = [item({ content: other, updatedAt: later(item().updatedAt) })];
    await press("Submit");
    await confirm();
    expect(await screen.findByText(/changed somewhere else/)).toBeVisible();
    expect(requests).not.toContain(POST_SUBMIT);
    await user.click(await button("Cancel"));
    expect(await body()).toHaveValue("From the other tab");
  });

  it("asks before it submits, then locks the email and keeps the result", async () => {
    items = [item()];
    nextCheck = checkOf([finding()], { trigger: "submit" });
    open("/work/mail");
    await press("Submit");
    const dialog = within(await screen.findByRole("dialog"));
    expect(dialog.getByRole("heading")).toHaveTextContent("Submit this email?");
    await user.click(dialog.getByRole("button", { name: "Cancel" }));
    expect(requests).not.toContain(POST_SUBMIT);

    await press("Submit");
    await confirm();
    expect(await screen.findByText(/^Submitted 8 December/)).toBeVisible();
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.queryByRole("button", { name: "Submit" })).toBeNull();
    // It can't be changed any more, so nothing asks the junior to look again.
    expect(result()).toHaveTextContent("1 place was still marked when you submitted it.");
    expect(screen.queryByText(/to look at again/)).toBeNull();
    expect(result()).toHaveFocus();
  });

  it.each([
    ["submitted", "2 places were still marked when you submitted it."],
    ["closed", "2 places were still marked when it was closed."],
  ] as const)("says in the past tense what was marked once it is %s", async (state, text) => {
    items = [item({ state })];
    checked = checkOf([finding(), finding({ kind: "question", location: "email.subject" })]);
    const { unmount } = open("/work/mail");
    await waitFor(() => expect(result()).toHaveTextContent(text));
    expect(result()).toHaveTextContent("1 of them had a question mark");
    expect(result()).not.toHaveTextContent(/look at again|isn't sure/);
    expect(screen.getByRole("list", { name: "Places that were still marked" })).toBeVisible();
    unmount();
    checked = checkOf([]);
    open("/work/mail");
    await waitFor(() => expect(result()).toHaveTextContent("Nothing was marked"));
  });

  it("says before submitting how many places are still marked", async () => {
    items = [item({ state: "checked", content: emailWith({ body: "Thx, Ben" }) })];
    checked = checkOf([finding({ span: { start: 0, end: 3 }, quote: "Thx" })]);
    open("/work/mail");
    await screen.findByText(/There is 1 thing/);
    await press("Submit");
    const dialog = within(await screen.findByRole("dialog"));
    expect(dialog.getByText(/^1 place is still marked\./)).toBeVisible();
    await user.click(dialog.getByRole("button", { name: "Cancel" }));
    // Changed since: whether it works now isn't known, so the dialog doesn't count it.
    await write("Something else");
    await press("Submit");
    expect(await screen.findByRole("dialog")).not.toHaveTextContent("still marked");
  });

  it("completes a failed check, also after submitting", async () => {
    items = [item({ state: "submitted" })];
    checked = checkOf([], { status: "failed", trigger: "submit" });
    nextCheck = checkOf([], { trigger: "submit" });
    open("/work/mail");
    await user.click(await button("Try the check again"));
    await wait(0);
    expect(result()).toHaveTextContent("Your email has been checked.");
    expect(screen.queryByRole("button", { name: "Try the check again" })).toBeNull();
  });

  it("says so when checking doesn't answer, and checks when asked again", async () => {
    items = [item()];
    open("/work/mail");
    instead[POST_CHECK] = refuse(500, "internal_error");
    await press();
    expect(await screen.findByRole("alert")).toHaveTextContent("Something went wrong");
    instead = {};
    await press();
    await wait(0);
    expect(screen.queryByRole("alert")).toBeNull();
    expect(result()).toHaveTextContent("Your email has been checked.");
  });

  it("checks and submits a workpaper, but not one that was replaced elsewhere", async () => {
    items = [paper()];
    nextCheck = checkOf([finding({ location: "wp.lines", span: { cells: ["B10"] } })]);
    open("/work/paper");
    await press();
    await wait(0);
    expect(result()).toHaveTextContent("Your workpaper has been checked. There is 1 thing");
    const content = { ...sheet, header: { ...sheet.header, title: "From another tab" } };
    items = [paper({ content, updatedAt: later(item().updatedAt) })];
    await press("Submit");
    await confirm();
    expect(await screen.findByText(/changed somewhere else/)).toBeVisible();
    expect(requests).not.toContain("POST /work-items/paper/submit");
    await user.click(await button("Cancel"));
    await heading("C-2 From another tab");
    await press("Submit");
    await confirm();
    expect(await screen.findByText(/^Submitted 8 December/)).toBeVisible();
  });
});

describe("marks", () => {
  const TEXT = "Dear Ben,\n\nThx for the ledger. Hurry up please.\n\nKind regards,\nLena";
  const words = (quote: string, part: Partial<Finding> = {}) => {
    const start = TEXT.indexOf(quote);
    return finding({ id: quote, span: { start, end: start + quote.length }, quote, ...part });
  };
  const found = [
    finding({ id: "code", location: "email.subject" }),
    words("Thx"),
    words("Hurry up", { kind: "question" }),
    finding({ id: "notice", location: "email.footer" }),
  ];
  const marked = () =>
    [...document.querySelectorAll("[data-mark]")].map((mark) => [
      mark.getAttribute("data-kind"),
      mark.firstChild?.textContent,
    ]);
  const places = () =>
    within(screen.getByRole("list", { name: "Places to look at again" }))
      .getAllByRole("listitem")
      .map((line) => line.textContent);
  const start = (part: Partial<Item> = {}) => {
    items = [item({ content: emailWith({ body: TEXT }), state: "checked", ...part })];
    checked = checkOf(found);
    return open("/work/mail");
  };
  const ready = () => waitFor(() => expect(marked().length).toBeGreaterThan(0));
  const button = (name: string) => screen.getByRole("button", { name });

  it("lie behind the text, show questions differently, and are listed in words", async () => {
    start();
    await ready();
    expect(marked()).toEqual([
      ["problem", "Thx"],
      ["question", "Hurry up"],
    ]);
    const layer = document.querySelector("[data-layer]");
    expect(layer).toHaveAttribute("aria-hidden", "true");
    expect(layer?.textContent?.replace(/[?\u200b]/g, "")).toBe(TEXT);
    expect(await body()).toHaveValue(TEXT);
    expect(document.querySelectorAll("[data-line=beside]")).toHaveLength(1);
    expect(document.querySelectorAll("[data-line=below]")).toHaveLength(1);
    expect(places()).toEqual([
      "The subject",
      "“Thx” in the message",
      "“Hurry up” in the message? Not sure",
      "The end of the message",
    ]);
  });

  it("lead to their words with the keyboard", async () => {
    start();
    await ready();
    button("“Hurry up” in the message").focus();
    await user.keyboard("{Enter}");
    const box = (await body()) as HTMLTextAreaElement;
    expect(box).toHaveFocus();
    expect(box.value.slice(box.selectionStart, box.selectionEnd)).toBe("Hurry up");
    await user.click(button("The subject"));
    expect(screen.getByLabelText("Subject")).toHaveFocus();
  });

  it("go away with their words, move with the others, and stay away after a reload", async () => {
    const { unmount } = start();
    await ready();
    const better = TEXT.replace("Thx", "Many thanks");
    await write(better);
    expect(marked()).toEqual([["question", "Hurry up"]]);
    fireEvent.change(screen.getByLabelText("Subject"), { target: { value: "[TWB-FY26] Sheets" } });
    expect(places()).toEqual(["“Hurry up” in the message? Not sure", "The end of the message"]);
    expect(screen.getByText(/2 marked places have changed since the check/)).toBeVisible();
    // The old words come back, but nobody checked them.
    await write(`${better} Thx`);
    await wait();
    expect(marked()).toEqual([["question", "Hurry up"]]);
    unmount();
    open("/work/mail");
    await ready();
    expect(places()).toEqual(["“Hurry up” in the message? Not sure"]);
    expect(JSON.stringify({ ...sessionStorage })).not.toContain("Hurry");
  });

  it("start again with the next check, also of the same text", async () => {
    start();
    await ready();
    await write("Something else");
    await write(TEXT);
    expect(marked()).toEqual([]);
    nextCheck = checkOf(found);
    await user.click(button("Check my work"));
    await waitFor(() => expect(marked()).toHaveLength(2));
  });

  it("find their place when the answer comes after more was typed", async () => {
    items = [item({ content: emailWith({ body: TEXT }) })];
    nextCheck = checkOf([words("Thx")], { status: "running", finishedAt: null });
    open("/work/mail");
    await body();
    await user.click(button("Check my work"));
    await waitFor(() => expect(marked()).toEqual([["problem", "Thx"]]));
    await write(TEXT.replace("Dear Ben,", "Dear Mr Clarke,").replace("Thx", "Thanks"));
    checked = checkOf(found);
    await wait(ASK_AGAIN_MS);
    await waitFor(() => expect(marked()).toEqual([["question", "Hurry up"]]));
  });

  it("stay on the text once it is submitted", async () => {
    start({ state: "submitted" });
    await ready();
    expect(marked()).toHaveLength(2);
    expect(document.querySelector("[data-layer]")).toBeNull();
    await user.click(button("“Thx” in the message"));
    expect(document.activeElement).toHaveAttribute("data-mark", "Thx");
    await user.click(button("The end of the message"));
    expect(document.activeElement).toHaveAttribute("data-field", "body");
  });

  it("are on the cells of a sheet", async () => {
    items = [paper({ state: "checked" })];
    checked = checkOf([
      finding({ id: "source", location: "wp.lines", span: { cells: ["B10"] } }),
      finding({ location: "wp.totals", span: { cells: ["D12", "D13"] }, kind: "question" }),
    ]);
    open("/work/paper");
    await waitFor(() => expect(places()).toEqual(["Cell B10", "Cells D12 and D13? Not sure"]));
    const cells = () =>
      [...document.querySelectorAll("[data-cell][data-kind]")].map((cell) => [
        cell.getAttribute("data-cell"),
        cell.getAttribute("data-kind"),
      ]);
    expect(cells()).toEqual([
      ["B10", "problem"],
      ["D12", "question"],
      ["D13", "question"],
    ]);
    await user.click(button("Cells D12 and D13"));
    expect(document.activeElement).toHaveAttribute("data-cell", "D12");
    expect(document.activeElement).toHaveTextContent("0 (look at this again, not sure)");

    // The API's answer is about another version than this one: then nothing is marked.
    await user.click(button("Upload a new version"));
    await user.upload(await screen.findByLabelText(/^File/), new File(["x"], "wp.xlsx"));
    items = [paper({ revision: 2 })];
    checked.newVersion = {
      updatedAt: later(item().updatedAt),
      stillThere: [{ findingId: "source", cells: ["B10"] }],
    };
    await user.click(button("Upload"));
    expect(await screen.findByText(/^This version hasn't been checked yet\./)).toBeVisible();
    expect(cells()).toEqual([]);
  });

  it("of an earlier version of a sheet: nobody knows yet whether that cell was changed", async () => {
    items = [paper({ state: "draft", revision: 2 })];
    const said = { id: "said", author: "mentor", level: 0, source: "template" } as const;
    checked = checkOf([finding({ location: "wp.lines", span: { cells: ["B10"] } })], {
      threads: [
        {
          ...{ id: "thread", state: "open", kind: "problem", level: 0, nextLevel: 1 },
          ...{ exampleFirst: false, pending: false, outcome: null, dispute: null },
          ...{ section: null, rule: null, places: [] },
          messages: [{ ...said, text: "Take another look.", createdAt: NOW.toISOString() }],
        },
      ],
    });
    open("/work/paper");
    expect(await screen.findByText(/^This was in the version before\./)).toBeVisible();
    expect(screen.queryByText(/You changed this place/)).toBeNull();
  });
});

describe("the marks of a sheet after a new version (M3.10)", () => {
  /** The same sheet with a line above the others. */
  const longer: WorkpaperContent = {
    ...sheet,
    lines: [
      { ...(sheet.lines[0] as WorkpaperContent["lines"][number]), description: "Deposit" },
      { ...(sheet.lines[0] as WorkpaperContent["lines"][number]), row: 11 },
    ],
  };
  const talk = (id: string, cells: string[]): CheckView["threads"][number] => ({
    ...{ id, state: "open", kind: "problem", level: 0, nextLevel: 1 },
    ...{ exampleFirst: false, pending: false, outcome: null, dispute: null },
    ...{ section: null, rule: null },
    places: [{ id, kind: "problem", location: "wp.lines", span: { cells }, quote: null }],
    messages: [
      {
        ...{ id: `said ${id}`, author: "mentor", level: 0, source: "template" },
        ...{ text: "Take another look.", createdAt: NOW.toISOString() },
      },
    ],
  });
  const found = (id: string, cells: string[]) =>
    finding({ id, threadId: id, location: "wp.lines", span: { cells } });
  const start = () => {
    items = [paper({ state: "checked" })];
    checked = checkOf([found("source", ["B10"]), found("total", ["C12"])], {
      threads: [talk("source", ["B10"]), talk("total", ["C12"])],
    });
  };
  /** What the API then holds: the line without a source is one row lower, the total has changed. */
  const change = () => {
    const updatedAt = later(items[0]?.updatedAt ?? "");
    items = [paper({ content: longer, state: "draft", revision: 2, updatedAt })];
    checked = {
      ...(checked as CheckView),
      newVersion: { updatedAt, stillThere: [{ findingId: "source", cells: ["B11"] }] },
    };
  };
  const marked = () =>
    [...document.querySelectorAll("[data-cell][data-kind]")].map((cell) =>
      cell.getAttribute("data-cell"),
    );
  const news = () => document.querySelector('[aria-label="Check"] [aria-live]')?.textContent;
  const uploadNew = async () => {
    await user.click(await button("Upload a new version"));
    await user.upload(await screen.findByLabelText(/^File/), new File(["x"], "wp.xlsx"));
    change();
    await user.click(await button("Upload"));
    await screen.findByText("This is the new version.");
  };
  const NEWS =
    /^This version hasn't been checked yet\. There is 1 thing to look at again\. The marks are from your last check.* Where a mark is gone, something changed or moved\. That doesn't say it is right now/;

  it("stay where the API still finds the same, and say that nothing was checked", async () => {
    start();
    open("/work/paper");
    await waitFor(() => expect(marked()).toEqual(["B10", "C12"]));
    await uploadNew();
    expect(marked()).toEqual(["B11"]);
    expect(news()).toMatch(NEWS);
    // The conversations say the same: one goes on, the other was in the version before.
    expect(screen.getByRole("button", { name: /^1 ?Cell B11$/ })).toBeVisible();
    expect(screen.getByRole("button", { name: /^2 ?Cell C12 in an earlier/ })).toBeVisible();
    // The mentor's words name the old address.
    expect(screen.getByText("In your new version this is at B11.")).toBeVisible();
    expect(screen.getAllByText(/^This was in the version before\./)).toHaveLength(1);
    await user.click(await button("Go to this place"));
    expect(document.activeElement).toHaveAttribute("data-cell", "B11");
    expect(requests).not.toContain("POST /work-items/paper/check");
  });

  it("never stand in the new sheet at an old place, not even for a moment", async () => {
    start();
    open("/work/paper");
    await waitFor(() => expect(marked()).toEqual(["B10", "C12"]));
    const seen = new Set<string>();
    const observer = new MutationObserver(() => {
      const isNew = screen.queryByText("Deposit") !== null;
      seen.add(`${isNew ? "new" : "old"} ${marked()}`);
    });
    observer.observe(document.body, { subtree: true, childList: true, attributes: true });
    await uploadNew();
    observer.disconnect();
    expect([...seen].sort()).toEqual(["new B11", "old B10,C12"]);
  });

  it("are the same after a reload", async () => {
    start();
    change();
    open("/work/paper");
    await waitFor(() => expect(marked()).toEqual(["B11"]));
    expect(news()).toMatch(NEWS);
  });

  it("go when the check can't be read again, and the new version is there all the same", async () => {
    start();
    open("/work/paper");
    await waitFor(() => expect(marked()).toEqual(["B10", "C12"]));
    instead["GET /work-items/paper/check"] = refuse(500, "internal_error");
    await uploadNew();
    expect(screen.getByText("Deposit")).toBeVisible();
    expect(marked()).toEqual([]);
    delete instead["GET /work-items/paper/check"];
    await user.click(await button("Try again"));
    await waitFor(() => expect(marked()).toEqual(["B11"]));
  });
});
