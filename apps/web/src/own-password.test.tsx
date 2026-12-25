/** Choosing one's own password (D-031), in the whole web app against a pretend API. */
import { QueryClientProvider } from "@tanstack/react-query";
import { createMemoryHistory, RouterProvider } from "@tanstack/react-router";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "./router";

/** What the pretend API holds. Tests change it. */
let signedIn: boolean;
let mustChoose: boolean;
let password: string;
/** Newest first, as the API sends them (D-032). Undefined: it can't be read. */
let resets: { admin: { name: string } | null; at: string }[] | undefined;
let sent: { path: string; body: unknown }[];

const json = (body: unknown, status = 200) => Response.json(body, { status });
const refuse = (status: number, code: string) => json({ error: { code } }, status);

async function pretendApi(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const path = String(input).replace(/^\/api/, "");
  const method = init?.method ?? "GET";
  const body = init?.body ? JSON.parse(String(init.body)) : {};
  if (method !== "GET") sent.push({ path: `${method} ${path}`, body });
  if (path === "/auth/sign-in/email") {
    signedIn = body.password === password;
    return signedIn ? json({}) : json({}, 401);
  }
  if (path === "/auth/sign-out") {
    signedIn = false;
    return json({});
  }
  if (!signedIn) return refuse(401, "not_signed_in");
  if (path === "/me") {
    const user = { id: "ada", name: "Ada", email: "ada@firm.test" };
    const organization = { id: "firm", name: "Firm" };
    return json({ user, organization, role: "admin", mustChoosePassword: mustChoose });
  }
  if (path === "/me/password-resets") {
    return resets ? json({ resets }) : refuse(500, "internal_error");
  }
  if (path === "/me/password") {
    if (body.newPassword === body.currentPassword) return refuse(422, "same_password");
    if (body.currentPassword !== password) return refuse(422, "wrong_password");
    password = body.newPassword;
    mustChoose = false;
    return json({ changed: true });
  }
  if (mustChoose) return refuse(403, "password_change_required");
  if (path === "/playbook") return json({ documents: [], skills: [], rules: [] });
  if (path === "/admin/users") {
    const people = [
      { id: "ada", name: "Ada", role: "admin" },
      { id: "jo", name: "Jo", role: "junior" },
    ];
    return json({
      users: people.map((p) => ({ ...p, email: `${p.id}@firm.test`, managerIds: [] })),
    });
  }
  if (path === "/admin/users/jo/password") return json({ reset: true });
  return refuse(404, "not_found");
}

function open(path: string) {
  const { router, queryClient } = createApp(createMemoryHistory({ initialEntries: [path] }));
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return router;
}
const heading = (name: string) => screen.findByRole("heading", { level: 1, name });
const field = {
  current: () => screen.getByLabelText(/^(Current password|Password from your admin)$/),
  new: () => screen.getByLabelText("New password, at least 12 characters"),
  repeat: () => screen.getByLabelText("New password again"),
};
/** With the keyboard only, from the first field on. */
async function choose(current: string, next: string, repeat = next) {
  await userEvent.clear(field.current());
  await userEvent.clear(field.new());
  await userEvent.clear(field.repeat());
  field.current().focus();
  await userEvent.keyboard(`${current}{Tab}${next}{Tab}${repeat}{Enter}`);
}
const FIRST = "first-from-the-admin";
const OWN = "chosen-by-the-person";
const CHOOSE = "Choose your own password";

beforeEach(() => {
  [signedIn, mustChoose, password, sent] = [true, true, FIRST, []];
  resets = [];
  vi.stubGlobal("fetch", vi.fn(pretendApi));
  vi.stubGlobal("scrollTo", vi.fn());
});
afterEach(() => vi.unstubAllGlobals());

describe("signing in with a first password", () => {
  it("leads to choosing one, says why, then opens the page that was wanted", async () => {
    signedIn = false;
    const router = open("/playbook");
    await userEvent.type(await screen.findByLabelText("Email"), "ada@firm.test");
    await userEvent.type(screen.getByLabelText("Password"), `${FIRST}{Enter}`);
    await waitFor(async () => expect(await heading(CHOOSE)).toHaveFocus());
    expect(screen.getByText(/The admin who gave you your password knows it/)).toBeVisible();
    // Somebody new doesn't think of it as their current one.
    expect(screen.getByLabelText("Password from your admin")).toBeVisible();
    expect(screen.queryByRole("navigation")).toBeNull();
    expect(screen.queryByRole("link")).toBeNull();
    await choose(FIRST, OWN);
    await heading("Playbook");
    expect(router.state.location.pathname).toBe("/playbook");
    expect(sent.at(-1)).toEqual({
      path: "POST /me/password",
      body: { currentPassword: FIRST, newPassword: OWN },
    });
  });

  it.each(["/", "/people", "/password", "/login"])("can't be got around at %s", async (path) => {
    const router = open(path);
    await heading(CHOOSE);
    expect(router.state.location.pathname).toBe("/first-password");
  });

  it("tells password managers whose password it is, and which is the new one", async () => {
    open("/");
    await heading(CHOOSE);
    expect(field.current()).toHaveAttribute("autocomplete", "current-password");
    expect(field.new()).toHaveAttribute("autocomplete", "new-password");
    expect(field.repeat()).toHaveAttribute("autocomplete", "new-password");
    const username = document.querySelector("input[autocomplete=username]");
    expect(username).toHaveValue("ada@firm.test");
  });

  it("shows what is wrong at its field, and sends nothing if the new ones differ", async () => {
    open("/");
    await heading(CHOOSE);
    await choose(FIRST, OWN, `${OWN}!`);
    await waitFor(() => expect(field.repeat()).toHaveFocus());
    expect(field.repeat()).toHaveAccessibleDescription("The two new passwords aren't the same.");
    expect(sent).toEqual([]);
    await choose("not-my-password", OWN);
    await waitFor(() => expect(field.current()).toHaveFocus());
    expect(field.current()).toHaveAccessibleDescription("This isn't the password from your admin.");
    await choose(FIRST, FIRST);
    await waitFor(() => expect(field.new()).toHaveFocus());
    expect(field.new()).toHaveAccessibleDescription(/differs from the current one/);
    expect(mustChoose).toBe(true);
  });

  it("can be left by signing out", async () => {
    open("/");
    await userEvent.click(await screen.findByRole("button", { name: "Sign out" }));
    expect(await screen.findByRole("button", { name: "Sign in" })).toBeVisible();
  });

  it("isn't asked of somebody who has chosen, or who isn't signed in", async () => {
    mustChoose = false;
    open("/first-password");
    await heading("People");
    signedIn = false;
    open("/first-password");
    expect(await screen.findByRole("button", { name: "Sign in" })).toBeVisible();
  });
});

it("any refused request leads to choosing a password, and back again", async () => {
  mustChoose = false;
  const router = open("/playbook");
  await heading("Playbook");
  mustChoose = true;
  await userEvent.click(screen.getByRole("link", { name: "People" }));
  await heading(CHOOSE);
  expect(router.state.location.search).toEqual({ redirect: "/people" });
  await choose(FIRST, OWN);
  await heading("People");
});

it("the password can be changed later, from beside the person's name", async () => {
  mustChoose = false;
  open("/people");
  await userEvent.click(await screen.findByRole("link", { name: "Change password" }));
  await heading("Change your password");
  expect(screen.getByLabelText("Current password")).toBeVisible();
  await choose(FIRST, OWN);
  await waitFor(() => expect(screen.getByText(/^Your password was changed/)).toHaveFocus());
  expect(password).toBe(OWN);
  expect(field.current()).toHaveValue("");
  expect(screen.getByRole("navigation", { name: "Main" })).toBeVisible();
});

describe("when an admin set a new first password", () => {
  // The time is in the reader's own time zone.
  const PRIYA =
    /^Priya Raman \(admin\) set a new first password for you on 25 December 2026, \d\d:00\.$/;
  const NOBODY =
    /^An admin who no longer has an account set a new first password for you on 3 February 2026, \d\d:00\.$/;
  const ADVICE = /^If you didn't ask for this, talk to somebody you trust at your firm\.$/;
  const TITLE = "New first passwords from an admin";
  const two = [
    { admin: { name: "Priya Raman" }, at: "2026-12-25T12:00:00.000Z" },
    { admin: null, at: "2026-02-03T12:00:00.000Z" },
  ];

  it("the person reads who and when above the form, with what to do", async () => {
    resets = two;
    open("/");
    await heading(CHOOSE);
    const lines = screen.getAllByText(/set a new first password for you on/);
    expect(lines.map((line) => line.textContent)).toEqual([
      expect.stringMatching(PRIYA),
      expect.stringMatching(NOBODY),
    ]);
    const advice = screen.getByText(ADVICE);
    for (const line of [...lines, advice])
      expect(line.compareDocumentPosition(field.current())).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    await choose(FIRST, OWN);
    await heading("People");
  });

  it("nothing is said at a first sign-in without one, nor under “Change password”", async () => {
    open("/");
    await heading(CHOOSE);
    expect(screen.queryByText(/set a new first password for you/)).toBeNull();
    expect(screen.queryByText(ADVICE)).toBeNull();
    await choose(FIRST, OWN);
    await userEvent.click(await screen.findByRole("link", { name: "Change password" }));
    await heading("Change your password");
    await waitFor(() =>
      expect(fetch).toHaveBeenCalledWith("/api/me/password-resets", expect.anything()),
    );
    expect(screen.queryByRole("heading", { name: TITLE })).toBeNull();
  });

  it("“Change password” lists every one under a heading, newest first", async () => {
    [mustChoose, resets] = [false, two];
    open("/password");
    const list = within(await screen.findByRole("region", { name: TITLE }));
    expect(list.getAllByRole("listitem").map((item) => item.textContent)).toEqual([
      expect.stringMatching(PRIYA),
      expect.stringMatching(NOBODY),
    ]);
  });

  it("a list that can't be read is said, and a password can still be chosen", async () => {
    resets = undefined;
    open("/");
    await heading(CHOOSE);
    expect(await screen.findByRole("alert")).toBeVisible();
    resets = two;
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText(PRIYA)).toBeVisible();
    await choose(FIRST, OWN);
    await heading("People");
  });
});

describe("the people page", () => {
  beforeEach(() => {
    mustChoose = false;
  });

  it("sets a new first password after saying what happens, and never one's own", async () => {
    open("/people");
    const openIt = await screen.findByRole("button", {
      name: "Set a new first password for Jo",
    });
    expect(
      screen.queryByRole("button", { name: "Set a new first password for Ada" }),
    ).not.toBeInTheDocument();
    await userEvent.click(openIt);
    const dialog = within(await screen.findByRole("dialog"));
    expect(dialog.getByText(/signed out everywhere/)).toBeVisible();
    expect(dialog.getByText(/Jo will see that you did this, and when\./)).toBeVisible();
    await userEvent.type(dialog.getByLabelText(/New first password/), FIRST);
    expect(sent).toEqual([]);
    await userEvent.click(dialog.getByRole("button", { name: "Set password" }));
    await waitFor(() => expect(screen.getByText(/^Jo has a new first password/)).toHaveFocus());
    expect(sent).toEqual([{ path: "PUT /admin/users/jo/password", body: { password: FIRST } }]);
  });

  it("says that a new person will choose their own password", async () => {
    open("/people");
    await userEvent.click(await screen.findByRole("button", { name: "Add a person" }));
    expect(await screen.findByText(/then choose their own/)).toBeVisible();
  });
});
