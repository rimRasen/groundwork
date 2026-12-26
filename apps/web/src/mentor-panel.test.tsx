/** The conversations beside the work, in jsdom against a pretend API (M5.6). */
import { QueryClientProvider } from "@tanstack/react-query";
import { createMemoryHistory, RouterProvider } from "@tanstack/react-router";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Thread } from "./components/work/conversations";
import { ASK_AGAIN_MS, type CheckView, type Finding } from "./components/work/use-check";
import { createApp } from "./router";

const NOW = new Date(2026, 11, 8, 10, 0);
const TEXT = "Dear Ben,\n\nThx for the ledger. Hurry up please.\n\nKind regards,\nLena";
const RULE = {
  id: "COMM-TONE-02",
  title: "No informal language",
  statement: "Client emails have no abbreviations.",
  goodExample: "Thank you for the ledger.",
};

const finding = (quote: string, threadId: string, part: Partial<Finding> = {}): Finding => {
  const start = TEXT.indexOf(quote);
  const span = { start, end: start + quote.length };
  return { id: quote, threadId, kind: "problem", location: "email.body", span, quote, ...part };
};
const said = (text: string, part: Partial<Thread["messages"][number]> = {}) => ({
  // The same message in two answers is one message.
  id: text,
  author: "mentor" as const,
  level: 0,
  source: "template" as const,
  text,
  createdAt: new Date().toISOString(),
  ...part,
});
const PLACES = [finding("Thx", "one"), finding("Hurry up", "two", { kind: "question" })];
const thread = (id: string, part: Partial<Thread> = {}): Thread => ({
  id,
  state: "open",
  kind: "problem",
  level: 0,
  nextLevel: 1,
  exampleFirst: false,
  pending: false,
  outcome: null,
  dispute: null,
  // Where the newest check, or an earlier one, found it: beside "Thx" or "Hurry up".
  places: PLACES.filter((place) => place.threadId === id).map(({ threadId: _, ...place }) => place),
  messages: part.state === "waiting" ? [] : [said(`Take another look at ${id}.`)],
  section: null,
  rule: null,
  ...part,
});
const viewOf = (threads: Thread[], part: Partial<CheckView> = {}): CheckView => ({
  checkId: "check",
  revision: 1,
  trigger: "check",
  status: "done",
  startedAt: NOW.toISOString(),
  finishedAt: NOW.toISOString(),
  findings: PLACES,
  threads,
  selfReview: null,
  lessHelp: [],
  hidden: 0,
  newVersion: null,
  ...part,
});

/** What the pretend API holds, and how it answers an action. */
let state: string;
let checked: CheckView | undefined;
/** The companies whose AI reads the text, as the API says. */
let textGoesTo: string[];
let answers: Record<string, () => Response | Promise<Response>>;
let requests: string[];
let bodies: unknown[];

const json = (body: unknown, status = 200) => Response.json(body, { status });
const refuse = (status: number, code: string) => () => json({ error: { code } }, status);

async function pretendApi(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const path = String(input).replace(/^\/api/, "");
  const request = `${init?.method ?? "GET"} ${path}`;
  requests.push(request);
  if (init?.body) bodies.push(JSON.parse(String(init.body)));
  const answer = answers[request];
  if (answer) return answer();
  if (path === "/me") {
    const user = { id: "jo", name: "Jo", email: "jo@firm.test" };
    return json({
      user,
      organization: { id: "firm", name: "Firm" },
      role: "junior",
      textGoesTo,
    });
  }
  if (path === "/engagements") return json({ engagements: [] });
  if (path === "/work-items/mail/missed-problems") return json({ reports: [] });
  if (path === "/work-items/mail/check") {
    if (request.startsWith("POST")) state = "checked";
    return checked ? json(checked) : refuse(404, "not_checked_yet")();
  }
  if (path === "/playbook/sections/CCS/5.2") {
    return json({
      document: { id: "CCS", name: "Client Communication Standard" },
      section: "5.2",
      title: "No informal language",
      text: "No emojis.\n\n> `Thank you`, in full\n\n| Symbol | Meaning |\n|---|---|\n| T | Agreed |",
    });
  }
  if (path === "/work-items/mail") {
    if (request.startsWith("PUT")) {
      state = "draft";
      return json({ revision: 2, updatedAt: new Date(2026, 11, 8, 10, 1).toISOString() });
    }
    return json({
      id: "mail",
      type: "email",
      content: {
        to: { type: "client", client: "TWB", name: "Ben Clarke" },
        subject: "Ledger",
        body: TEXT,
        attachments: [],
      },
      state,
      aiAssisted: false,
      revision: 1,
      updatedAt: NOW.toISOString(),
      submittedAt: state === "submitted" ? NOW.toISOString() : null,
      engagement: { code: "TWB-FY26", client: "TWB" },
    });
  }
  throw new Error(`unexpected request: ${request}`);
}

const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
const wait = (ms = 0) => act(() => vi.advanceTimersByTimeAsync(ms));
const panel = () => within(screen.getByRole("complementary", { name: "Mentor" }));
const conversation = (id: string) => {
  const found = document.querySelector<HTMLElement>(`[data-thread="${id}"]`);
  if (!found) throw new Error(`no conversation ${id}`);
  return found;
};
const inside = (id: string) => within(conversation(id));
const press = (id: string, name: string) => user.click(inside(id).getByRole("button", { name }));
const unfolded = () =>
  [...document.querySelectorAll("[data-thread]")]
    .filter((one) => one.querySelector("[aria-expanded=true]"))
    .map((one) => one.getAttribute("data-thread"));
const marks = () =>
  [...document.querySelectorAll("[data-layer] [data-mark]")].map((mark) =>
    mark.getAttribute("data-mark"),
  );
const places = () =>
  screen.queryByRole("list", { name: "Places to look at again" })?.textContent ?? "";
const news = () => panel().getByText(/./, { selector: "[aria-live=polite] p" }).textContent;
const message = () => screen.getByLabelText<HTMLTextAreaElement>("Message");

async function open(view?: CheckView) {
  checked = view;
  if (!view) state = "draft";
  const { router, queryClient } = createApp(
    createMemoryHistory({ initialEntries: ["/work/mail"] }),
  );
  const { unmount } = render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  await screen.findByRole("complementary", { name: "Mentor" });
  if (view?.threads.length) await waitFor(() => conversation(view.threads[0]?.id ?? ""));
  return { router, unmount };
}
/** An answer that comes when the test says so. */
function held() {
  let release: (view: CheckView) => void = () => {};
  const response = new Promise<Response>((resolve) => {
    release = (view) => resolve(json(view));
  });
  return { answer: () => response, release: (view: CheckView) => release(view) };
}

const one = () => thread("one");
const two = (part: Partial<Thread> = {}) => thread("two", { kind: "question", ...part });

beforeEach(() => {
  vi.useFakeTimers({ now: NOW });
  vi.stubGlobal("jest", { advanceTimersByTime: vi.advanceTimersByTime });
  vi.stubGlobal("fetch", vi.fn(pretendApi));
  vi.stubGlobal("scrollTo", vi.fn());
  sessionStorage.clear();
  state = "checked";
  textGoesTo = [];
  answers = {};
  requests = [];
  bodies = [];
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("the list of conversations", () => {
  it("unfolds the first open one, and says how many wait but not why", async () => {
    const waiting = thread("three", { state: "waiting", nextLevel: null });
    await open(viewOf([one(), two(), waiting]));
    expect(unfolded()).toEqual(["one"]);
    expect(panel().getByText("2 open, 1 waiting")).toBeVisible();
    expect(panel().getByText("1 more waiting")).toBeVisible();
    expect(conversation("one")).toHaveTextContent("1“Thx” in the message");
    expect(conversation("two")).toHaveTextContent("Not sure");
    // Always there, folded or waiting too.
    for (const id of ["one", "two", "three"]) {
      expect(inside(id).getByRole("button", { name: /^Short on time/ })).toBeVisible();
      expect(inside(id).getByRole("button", { name: "I think this is wrong" })).toBeVisible();
    }
  });

  it("connects a conversation with its mark, both ways", async () => {
    await open(viewOf([one(), two()]));
    const numbers = [...document.querySelectorAll("[data-layer] [data-number]")];
    expect(numbers.map((mark) => mark.getAttribute("data-number"))).toEqual(["1", "2"]);
    // A click in the marked words, as the browser reports it.
    message().setSelectionRange(TEXT.indexOf("Hurry") + 2, TEXT.indexOf("Hurry") + 2);
    fireEvent.click(message());
    expect(unfolded()).toEqual(["two"]);
    await user.click(inside("one").getByRole("button", { name: /Thx/ }));
    expect(unfolded()).toEqual(["one"]);
    await press("one", "Go to this place");
    expect(message()).toHaveFocus();
    expect(message().value.slice(message().selectionStart, message().selectionEnd)).toBe("Thx");
    // The list of places does the same for the keyboard.
    await user.click(screen.getByRole("button", { name: "“Hurry up” in the message" }));
    expect(unfolded()).toEqual(["two"]);
  });

  it("are one step away from the work, because on a phone they are below it", async () => {
    await open(viewOf([one(), two()]));
    await user.click(screen.getByRole("button", { name: "Go to conversation 1" }));
    expect(inside("one").getByRole("button", { expanded: true })).toHaveFocus();
    await user.click(screen.getByRole("button", { name: /^“Hurry up” in the message/ }));
    await user.click(screen.getByRole("button", { name: "Go to conversation 2" }));
    expect(inside("two").getByRole("button", { expanded: true })).toHaveFocus();
  });

  it("folds closed ones to one line, which can be read again", async () => {
    const createdAt = new Date(2026, 11, 8, 9, 0).toISOString();
    const messages = [said("Take another look at one.", { createdAt }), said("That works now.")];
    const closed = thread("one", { state: "closed", outcome: "fixed_after_flag", messages });
    await open(viewOf([two(), closed], { findings: [finding("Hurry up", "two")] }));
    expect(conversation("one")).toHaveTextContent(/^1“Thx” in the messageFixed$/);
    await user.click(inside("one").getByRole("button"));
    expect(inside("one").getByText("That works now.")).toBeVisible();
  });

  it("are called by their place also while a new check hasn't found it yet", async () => {
    const running = { status: "running", finishedAt: null, findings: [] as Finding[] } as const;
    await open(viewOf([thread("one", { pending: true })], running));
    expect(conversation("one")).toHaveTextContent("“Thx” in the message");
  });

  it("says what to do before a check, and is honest when nothing was found", async () => {
    await open();
    expect(panel().getByText("Press “Check my work” when you want feedback.")).toBeVisible();
    checked = viewOf([], { findings: [] });
    await user.click(screen.getByRole("button", { name: "Check my work" }));
    expect(await panel().findByText("Nothing found in this check.")).toBeVisible();
  });
});

describe("after the worked example", () => {
  const part = { state: "closed", outcome: "revealed", level: 3, nextLevel: null } as const;
  const shown = () => thread("one", { ...part, rule: RULE });
  const order = () =>
    [...document.querySelectorAll("[data-thread]")].map((one) => one.getAttribute("data-thread"));
  const third = (more: Partial<Thread> = {}) => thread("three", { nextLevel: null, ...more });

  it("the conversation stays where the junior reads it, and still counts", async () => {
    await open(viewOf([one(), two(), third({ state: "waiting" })]));
    expect(panel().getByText("2 open, 1 waiting")).toBeVisible();
    // The API puts closed ones last, and opens the next.
    answers["POST /threads/one/short-on-time"] = () => json(viewOf([two(), third(), shown()]));
    await press("one", "Short on time: show me the fix");
    await waitFor(() => expect(conversation("one")).toHaveTextContent("Example shown"));
    expect(order()).toEqual(["one", "two", "three"]);
    // All three places still have to be changed.
    expect(panel().getByText("3 open")).toBeVisible();
  });

  it("the order is the same after a reload, with the waiting ones last", async () => {
    const earlier = said("Take another look.", {
      createdAt: new Date(2026, 11, 8, 9).toISOString(),
    });
    const waiting = third({ state: "waiting" });
    await open(viewOf([two(), waiting, { ...shown(), messages: [earlier] }]));
    expect(order()).toEqual(["one", "two", "three"]);
    expect(unfolded()).toEqual(["two"]);
    expect(panel().getByText("2 open, 1 waiting")).toBeVisible();
  });

  it("it stops counting once a check finds it fixed, or the work is submitted", async () => {
    const findings = [finding("Hurry up", "two")];
    const { unmount } = await open(viewOf([two(), shown()], { findings }));
    expect(panel().getByText("1 open")).toBeVisible();
    unmount();
    state = "submitted";
    await open(viewOf([shown()], { trigger: "submit" }));
    expect(panel().getByText("0 open")).toBeVisible();
  });
});

describe("where the text goes", () => {
  const CHECKING =
    "When you check or submit this, an AI service of Google reads the whole text, with the names and amounts in it.";
  const WRITING =
    "What you write here goes to an AI service of Google, with this conversation and the words in your work that it is about.";

  it("is said before the first check, and tied to its button", async () => {
    textGoesTo = ["Google"];
    await open();
    // Beside "Check my work", and beside the buttons of the step before the first check.
    expect(screen.getAllByText(CHECKING)).toHaveLength(2);
    for (const name of ["Check my work", "I think it's clean"]) {
      const button = screen.getByRole("button", { name });
      expect(button).toHaveAccessibleDescription(CHECKING);
    }
  });

  it("is said where the junior writes to the mentor, once", async () => {
    textGoesTo = ["Google"];
    await open(viewOf([one(), two()]));
    expect(screen.getAllByText(WRITING)).toHaveLength(1);
    expect(inside("one").getByLabelText("Your reply")).toHaveAccessibleDescription(WRITING);
  });

  it("isn't claimed when nothing leaves our computers", async () => {
    await open(viewOf([one(), two()]));
    expect(screen.queryByText(/an AI service of/)).toBeNull();
  });
});

describe("hints", () => {
  it("come one at a time; the section at level 2, the rule only at level 3", async () => {
    await open(viewOf([one(), two()]));
    const flag = said("Take another look at one.");
    const question = said("What would the reader think?", { level: 1 });
    const level1 = thread("one", { level: 1, nextLevel: 2, messages: [flag, question] });
    answers["PUT /threads/one/level"] = () => json(viewOf([level1, two()]));
    await press("one", "Give me a hint");
    await waitFor(() => expect(conversation("one")).toHaveTextContent("What would the reader"));
    expect(bodies.at(-1)).toEqual({ level: 1 });
    expect(news()).toBe("“Thx” in the message: What would the reader think?");
    expect(inside("one").getByText("Question")).toHaveAttribute("aria-current", "step");
    // The next hint is one key away.
    expect(inside("one").getByRole("button", { name: "Another hint" })).toHaveFocus();
    expect(requests.join()).not.toContain("playbook");

    const pointer = said("Section 5.2 is about this.", { level: 2 });
    const section = { document: "CCS", section: "5.2" };
    const level2 = { ...level1, level: 2 as const, nextLevel: 3 as const, section };
    level2.messages = [flag, question, pointer];
    answers["PUT /threads/one/level"] = () => json(viewOf([level2, two()]));
    await press("one", "Another hint");
    expect(await inside("one").findByText("No emojis.")).toBeVisible();
    expect(inside("one").getByText("Thank you").tagName).toBe("CODE");
    expect(inside("one").getByRole("cell", { name: "Agreed" })).toBeVisible();
    expect(inside("one").getByRole("button", { name: "Show me a worked example" })).toBeVisible();
    expect(conversation("one")).not.toHaveTextContent(RULE.statement);

    const example = said("Here is one that works.", { level: 3 });
    const level3: Thread = { ...level2, level: 3, nextLevel: null, rule: RULE };
    Object.assign(level3, { state: "closed", outcome: "revealed" });
    level3.messages = [flag, question, pointer, example];
    answers["PUT /threads/one/level"] = () => json(viewOf([two(), level3]));
    await press("one", "Show me a worked example");
    expect(await inside("one").findByText(`The rule: ${RULE.title}`)).toBeVisible();
    // It is closed now, but there is something to read, so it stays unfolded and marked.
    expect(unfolded()).toEqual(["one"]);
    expect(inside("one").getByText("Example shown")).toBeVisible();
    expect(marks()).toEqual(["Thx", "Hurry up"]);
    // The button is gone, so the focus went to the newest words.
    await waitFor(() => expect(document.activeElement).toHaveTextContent("Here is one that works"));
  });

  it("offer the example beside the question when the rule comes up for the first time", async () => {
    const first = thread("one", { exampleFirst: true });
    await open(viewOf([first, two()]));
    const buttons = inside("one").getAllByRole("button");
    const names = buttons.map((button) => button.textContent);
    expect(names).toEqual(expect.arrayContaining(["Think it through", "Show me an example"]));
    expect(names).not.toContain("Another hint");
    expect(names).not.toContain("Give me a hint");
    // Neither looks like the better choice, and nobody else learns of it.
    const [think, example] = ["Think it through", "Show me an example"].map((name) =>
      inside("one").getByRole("button", { name }),
    );
    expect(think?.className).toBe(example?.className);
    expect(conversation("one")).toHaveTextContent("no manager or admin sees which one you choose");

    const question = said("What would the reader think?", { level: 1 });
    const level1 = thread("one", {
      level: 1,
      nextLevel: 2,
      messages: [...first.messages, question],
    });
    answers["PUT /threads/one/level"] = () => json(viewOf([level1, two()]));
    await press("one", "Think it through");
    await waitFor(() => expect(conversation("one")).toHaveTextContent("What would the reader"));
    expect(bodies.at(-1)).toEqual({ level: 1 });
    expect(inside("one").getByRole("button", { name: "Another hint" })).toBeVisible();
    expect(inside("one").queryByRole("button", { name: "Show me an example" })).toBeNull();
  });

  it("go straight to the example when that is what they choose", async () => {
    const first = thread("one", { exampleFirst: true });
    await open(viewOf([first, two()]));
    const example = said("Here is one that works.", { level: 3 });
    const level3 = thread("one", { level: 3, nextLevel: null, rule: RULE, state: "closed" });
    Object.assign(level3, { outcome: "revealed", messages: [...first.messages, example] });
    answers["PUT /threads/one/level"] = () => json(viewOf([two(), level3]));
    await press("one", "Show me an example");
    expect(await inside("one").findByText(`The rule: ${RULE.title}`)).toBeVisible();
    expect(bodies.at(-1)).toEqual({ level: 3 });
    expect(unfolded()).toEqual(["one"]);
    // The example ends the help, not the work.
    expect(conversation("one")).toHaveTextContent("Now change your work, then check it again.");
    fireEvent.change(message(), { target: { value: TEXT.replace("Thx", "Thank you") } });
    await wait(2_000);
    expect(conversation("one")).not.toHaveTextContent("Now change your work");
    expect(conversation("one")).toHaveTextContent("Check again to see if it works now.");
  });

  it("say so when the problem at that place was changed, until the next check", async () => {
    await open(viewOf([one(), two()]));
    fireEvent.change(message(), { target: { value: TEXT.replace("Thx", "Thank you") } });
    await wait(2_000);
    expect(conversation("one")).toHaveTextContent("Check again to see if it works now.");
    expect(conversation("one")).toHaveTextContent("“Thx” in the message");
    expect(conversation("two")).not.toHaveTextContent("Check again");
  });

  it("show the newest state when another tab was faster", async () => {
    await open(viewOf([one(), two()]));
    answers["PUT /threads/one/level"] = refuse(409, "thread_closed");
    const closed = thread("one", { state: "closed", outcome: "fine_as_it_is" });
    checked = viewOf([two(), closed]);
    await press("one", "Give me a hint");
    expect(await inside("one").findByRole("alert")).toHaveTextContent(
      "has changed in the meantime",
    );
    expect(conversation("one")).toHaveTextContent("Fine as it is");
  });
});

describe("closing", () => {
  it("takes the mark and the place away when it is fine as it is", async () => {
    await open(viewOf([one(), two()]));
    expect(places()).toContain("Hurry up");
    expect(inside("one").queryByRole("button", { name: "It's fine as it is" })).toBeNull();
    await user.click(inside("two").getByRole("button", { name: /Hurry up/ }));
    const closed = two({ state: "closed", outcome: "fine_as_it_is" });
    answers["POST /threads/two/fine-as-it-is"] = () => json(viewOf([one(), closed]));
    await press("two", "It's fine as it is");
    await waitFor(() => expect(marks()).toEqual(["Thx"]));
    expect(places()).toBe("“Thx” in the message");
    expect(screen.getByText(/There is 1 thing to look at again/)).toBeVisible();
    expect(screen.queryByText(/changed since the check/)).toBeNull();
    expect(unfolded()).toEqual(["one"]);
  });

  it("shows the fix at once, also on one that waits, and never asks back", async () => {
    await open(viewOf([one(), two({ state: "waiting", nextLevel: null })]));
    const messages = [said("Here is one that works.", { level: 3 })];
    const section = { document: "CCS", section: "5.2" };
    const part = { state: "closed", outcome: "short_on_time", level: 3 } as const;
    const shown = two({ ...part, nextLevel: null, messages, section, rule: RULE });
    answers["POST /threads/two/short-on-time"] = () => json(viewOf([one(), shown]));
    await press("two", "Short on time: show me the fix");
    await waitFor(() => expect(unfolded()).toEqual(["two"]));
    expect(await inside("two").findByText(RULE.statement)).toBeVisible();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(inside("two").queryByRole("button", { name: /^Short on time/ })).toBeNull();
    expect(inside("two").getByRole("button", { name: "I think this is wrong" })).toBeVisible();
  });

  it("sends a dispute with or without a reason, and then stops asking", async () => {
    await open(viewOf([one(), two()]));
    await press("one", "I think this is wrong");
    const reason = inside("one").getByLabelText(/^Why\?/);
    expect(reason).toHaveFocus();
    expect(reason).toHaveAccessibleDescription(/An admin of your firm reads this/);
    answers["POST /threads/one/dispute"] = refuse(500, "internal_error");
    await user.keyboard("Our client writes like this");
    await press("one", "Send to an admin");
    await inside("one").findByRole("alert");
    expect(reason).toHaveValue("Our client writes like this");

    const messages = [said("Take another look at one."), said("Thanks. You can carry on.")];
    const disputed = thread("one", {
      ...{ state: "disputed", dispute: "open", nextLevel: null, messages },
    });
    answers["POST /threads/one/dispute"] = () => json(viewOf([two(), disputed]));
    await press("one", "Send to an admin");
    expect(await inside("one").findByText("Thanks. You can carry on.")).toBeVisible();
    expect(bodies.at(-1)).toEqual({ reason: "Our client writes like this" });
    expect(inside("one").getByText("With an admin")).toBeVisible();
    expect(inside("one").queryByRole("button", { name: "I think this is wrong" })).toBeNull();
    expect(inside("one").getByRole("button", { name: /^Short on time/ })).toBeVisible();
    // Still marked, so the conversation has its place, but not a thing to look at again.
    expect(marks()).toEqual(["Thx", "Hurry up"]);
    expect(places()).toBe("“Hurry up” in the message? Not sure");
  });
});

describe("what an admin decided", () => {
  it("is told also when the conversation is closed and folded: the junior was right", async () => {
    const closed = { state: "closed", outcome: "disputed_upheld", nextLevel: null } as const;
    await open(viewOf([two(), thread("one", { ...closed, dispute: "upheld" })]));
    expect(inside("one").getByText("You were right")).toBeVisible();
    expect(inside("one").getByText(/agrees with you.*You don't need to change it/)).toBeVisible();
  });

  it("says that asking was fine, and lets the junior go on: the rule applies", async () => {
    const messages = [said("Take another look at one."), said("The rule applies. Let's go on.")];
    await open(viewOf([thread("one", { dispute: "rejected", level: 1, nextLevel: 2, messages })]));
    expect(inside("one").getByText("Answered")).toBeVisible();
    // The mentor says it, so the page doesn't say it too, except while it is folded.
    expect(inside("one").getByText("The rule applies. Let's go on.")).toBeVisible();
    expect(inside("one").queryByText(/It was fine to ask/)).toBeNull();
    expect(inside("one").getByRole("button", { name: /^Short on time/ })).toBeVisible();
    // One dispute per conversation.
    expect(inside("one").queryByRole("button", { name: "I think this is wrong" })).toBeNull();
  });
});

describe("typing back", () => {
  const POST = "POST /threads/one/messages";
  const box = () => inside("one").getByLabelText<HTMLInputElement>("Your reply");
  const replied = () => {
    const messages = [
      said("Take another look at one."),
      said("Too short?", { author: "junior", source: "typed" }),
      said("That isn't what this is about.", { source: "generated" }),
    ];
    return thread("one", { messages });
  };

  it("says that the mentor is typing, then shows who wrote what", async () => {
    await open(viewOf([one(), two()]));
    const reply = held();
    answers[POST] = reply.answer;
    await user.type(box(), "Too short?{Enter}");
    expect(inside("one").getByText("The mentor is typing…")).toBeVisible();
    await user.keyboard("{Enter}");
    expect(requests.filter((request) => request === POST)).toHaveLength(1);
    reply.release(viewOf([replied(), two()]));
    await waitFor(() => expect(box()).toHaveValue(""));
    expect(inside("one").queryByText("The mentor is typing…")).toBeNull();
    expect(inside("one").getByText("Mentor · reply written by AI")).toBeVisible();
    expect(news()).toContain("That isn't what this is about.");
    expect(box()).toHaveFocus();
  });

  it("keeps what was typed when it fails, also through a reload", async () => {
    const { unmount } = await open(viewOf([one(), two()]));
    answers[POST] = refuse(500, "internal_error");
    await user.type(box(), "Too short?{Enter}");
    expect(await inside("one").findByRole("alert")).toHaveTextContent("Something went wrong");
    expect(box()).toHaveValue("Too short?");
    unmount();
    await open(viewOf([one(), two()]));
    expect(box()).toHaveValue("Too short?");
  });

  it("doesn't take the focus from someone who went on with the email", async () => {
    await open(viewOf([one(), two()]));
    const reply = held();
    answers[POST] = reply.answer;
    await user.type(box(), "show me{Enter}");
    await user.click(message());
    const part = { state: "closed", outcome: "revealed", level: 3, nextLevel: null } as const;
    reply.release(viewOf([two(), thread("one", { ...part, rule: RULE })]));
    expect(await inside("one").findByText(RULE.statement)).toBeVisible();
    expect(message()).toHaveFocus();
  });

  it("asks again for a reply that was on its way when the page was reloaded", async () => {
    const [flag, typed] = replied().messages;
    if (!flag || !typed) throw new Error("no messages");
    await open(viewOf([thread("one", { messages: [flag, typed] }), two()]));
    checked = viewOf([replied(), two()]);
    await wait(ASK_AGAIN_MS);
    expect(await inside("one").findByText("That isn't what this is about.")).toBeVisible();
  });

  it("never lets a late answer replace a newer check", async () => {
    await open(viewOf([one(), two()]));
    const reply = held();
    answers[POST] = reply.answer;
    await user.type(box(), "Too short?{Enter}");
    const fixed = thread("one", { state: "closed", outcome: "fixed_after_flag" });
    const startedAt = new Date(2026, 11, 8, 10, 5).toISOString();
    const findings = [finding("Hurry up", "two", { kind: "question" })];
    checked = viewOf([two(), fixed], { checkId: "newer", startedAt, findings });
    await user.click(screen.getByRole("button", { name: "Check my work" }));
    await waitFor(() => expect(marks()).toEqual(["Hurry up"]));
    reply.release(viewOf([replied(), two()]));
    await wait();
    await wait();
    expect(marks()).toEqual(["Hurry up"]);
    expect(conversation("one")).toHaveTextContent("Fixed");
  });

  it("keeps an answer that a slower request about the same check doesn't know", async () => {
    const running = { status: "running", finishedAt: null } as const;
    await open(viewOf([one(), two()], running));
    // Asked for before the hint, answered after it.
    const poll = held();
    answers["GET /work-items/mail/check"] = poll.answer;
    await wait(ASK_AGAIN_MS);
    const messages = [said("Take another look at one."), said("Who reads it?", { level: 1 })];
    const next = thread("one", { level: 1, nextLevel: 2, messages });
    answers["PUT /threads/one/level"] = () => json(viewOf([next, two()], running));
    await press("one", "Give me a hint");
    expect(await inside("one").findByText("Who reads it?")).toBeVisible();
    poll.release(viewOf([one(), two()], running));
    await wait();
    expect(inside("one").getByText("Who reads it?")).toBeVisible();
  });
});

it("has nothing to announce when an earlier visit's conversations open", async () => {
  await open(viewOf([one(), two()]));
  expect(document.querySelector("[aria-live=polite].sr-only")).toBeEmptyDOMElement();
});

it("keeps the help readable after submitting", async () => {
  state = "submitted";
  const closed = thread("one", { state: "closed", outcome: "overridden" });
  await open(viewOf([closed], { trigger: "submit", findings: [finding("Thx", "one")] }));
  expect(conversation("one")).toHaveTextContent("Submitted as it was");
  const mark = document.querySelector<HTMLElement>("[data-mark]");
  if (!mark) throw new Error("no mark");
  await user.click(mark);
  expect(unfolded()).toEqual(["one"]);
  expect(inside("one").getByRole("button", { name: "Give me a hint" })).toBeVisible();
  expect(inside("one").queryByLabelText("Your reply")).toBeNull();
});

it("asks for no change after the example once the work is submitted", async () => {
  state = "submitted";
  const closed = thread("one", { state: "closed", outcome: "revealed", level: 3, rule: RULE });
  await open(viewOf([closed], { trigger: "submit", findings: [finding("Thx", "one")] }));
  await user.click(inside("one").getByRole("button", { name: /Thx/ }));
  expect(conversation("one")).toHaveTextContent(`The rule: ${RULE.title}`);
  expect(conversation("one")).not.toHaveTextContent("Now change your work");
});
