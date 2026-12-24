/** The junior's workspace in jsdom, against a pretend API: the list, an email, a workpaper. */
import { QueryClientProvider } from "@tanstack/react-query";
import { createBrowserHistory, createMemoryHistory, RouterProvider } from "@tanstack/react-router";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SAVE_AFTER_MS } from "./components/work/autosave";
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
  updatedAt: string;
};
/** What the pretend API holds. Tests change it. */
let signedIn: boolean;
let items: Item[];
let instead: Record<string, () => Response>;
let requests: string[];
let lastForm: FormData | undefined;

const item = (part: Partial<Item> = {}): Item => ({
  id: "mail",
  type: "email",
  content: emailWith(),
  state: "draft",
  aiAssisted: false,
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
  const other = instead[`${method} ${path}`];
  if (other) return other();
  if (path === "/auth/sign-in/email") signedIn = true;
  if (path === "/auth/sign-out") signedIn = false;
  if (path.startsWith("/auth/")) return json({});
  if (!signedIn) return refuse(401, "not_signed_in")();
  if (path === "/me") {
    const user = { id: "jo", name: "Jo", email: "jo@firm.test" };
    return json({ user, organization: { id: "firm", name: "Firm" }, role: "junior" });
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
      engagement: "TWB-FY26",
      title: content && ("subject" in content ? content.subject : content.header.title),
    }));
    return json({ items: listed });
  }
  if (init?.body instanceof FormData) {
    lastForm = init.body;
    if (method === "POST") items = [paper(), ...items];
    return json({ id: "paper", revision: 2 }, method === "POST" ? 201 : 200);
  }
  const body = init?.body ? JSON.parse(String(init.body)) : undefined;
  if (method === "POST") {
    items = [item({ content: body.content }), ...items];
    return json({ id: "mail" }, 201);
  }
  const found = items.find(({ id }) => path === `/work-items/${id}`);
  if (!found) return refuse(404, "work_item_not_found")();
  if (method === "PUT") {
    if (found.state === "submitted") return refuse(409, "already_submitted")();
    if (found.updatedAt !== body.updatedAt) return refuse(409, "changed_elsewhere")();
    const updatedAt = later(found.updatedAt);
    Object.assign(found, body, { state: "draft", updatedAt });
    return json({ revision: 1, updatedAt });
  }
  const submittedAt = found.state === "submitted" ? found.updatedAt : null;
  return json({
    ...found,
    submittedAt,
    revision: 1,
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
    expect(await screen.findByText("Ben Clarke (Someone at Tidewater)")).toBeVisible();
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

  it("says what isn't available yet, and leaves room for the mentor", async () => {
    items = [item()];
    open("/work/mail");
    expect(await button("Check my work")).toBeDisabled();
    expect(await button("Submit")).toBeDisabled();
    expect(screen.getByText("Checking and submitting aren't available yet.")).toBeVisible();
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
