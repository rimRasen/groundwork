/** The whole web app in jsdom, against a pretend API: sign-in, navigation and the people page. */
import { QueryClientProvider } from "@tanstack/react-query";
import { createMemoryHistory, RouterProvider } from "@tanstack/react-router";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "./router";
import { NAVIGATION, type Role } from "./session";

type Listed = { id: string; name: string; email: string; role: Role; managerIds: string[] };
const person = (name: string, role: Role, managerIds: string[] = []): Listed => {
  const id = name.toLowerCase();
  return { id, name, email: `${id}@firm.test`, role, managerIds };
};

/** What the pretend API holds. Tests change it. */
let signedIn: Role | null;
let people: Listed[];
/** Answers for one request, instead of the normal one: "POST /admin/users". */
let instead: Record<string, () => Response>;
let requests: string[];

const json = (body: unknown, status = 200) => Response.json(body, { status });
const refuse = (status: number, code: string, fields?: string[]) => () =>
  json({ error: { code, ...(fields ? { fields } : {}) } }, status);

async function pretendApi(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const path = String(input).replace(/^\/api/, "");
  const method = init?.method ?? "GET";
  requests.push(`${method} ${path}`);
  const other = instead[`${method} ${path}`];
  if (other) return other();
  const body = init?.body ? JSON.parse(String(init.body)) : {};
  if (path === "/auth/sign-in/email") {
    if (body.password !== "right-password") return json({ code: "INVALID" }, 401);
    signedIn = "admin";
    return json({});
  }
  if (path === "/auth/sign-out") {
    signedIn = null;
    return json({ success: true });
  }
  if (!signedIn) return refuse(401, "not_signed_in")();
  if (path === "/me") {
    const user = { id: "ada", name: "Ada", email: "ada@firm.test" };
    return json({ user, organization: { id: "firm", name: "Firm" }, role: signedIn });
  }
  if (path === "/playbook") return json({ documents: [], skills: [], rules: [] });
  if (path === "/admin/users" && method === "GET") return json({ users: people });
  if (path === "/admin/users") {
    people = [...people, person(body.name, body.role)];
    return json({ id: "new" }, 201);
  }
  const [, , what, id, juniorId] = path.split("/");
  const change = (junior: string, edit: (ids: string[]) => string[]) => {
    people = people.map((p) => (p.id === junior ? { ...p, managerIds: edit(p.managerIds) } : p));
  };
  if (what === "users") {
    people = people.filter((p) => p.id !== id);
    return json({ deleted: true });
  }
  if (method === "POST") {
    change(body.juniorId, (ids) => [...ids, body.managerId]);
    return json({ assigned: true }, 201);
  }
  change(juniorId ?? "", (ids) => ids.filter((managerId) => managerId !== id));
  return json({ assigned: false });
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
const button = (name: string | RegExp) => screen.findByRole("button", { name });
const heading = (name: string) => screen.findByRole("heading", { level: 1, name });

beforeEach(() => {
  signedIn = "admin";
  people = [
    person("Ada", "admin"),
    person("Max", "manager"),
    person("Mia", "manager"),
    person("Jo", "junior", ["mia"]),
  ];
  instead = {};
  requests = [];
  vi.stubGlobal("fetch", vi.fn(pretendApi));
  vi.stubGlobal("scrollTo", vi.fn());
});
afterEach(() => vi.unstubAllGlobals());

describe("signing in", () => {
  const fillIn = async (password: string) => {
    await userEvent.type(await screen.findByLabelText("Email"), "ada@firm.test");
    await userEvent.type(screen.getByLabelText("Password"), password);
    await userEvent.click(await button("Sign in"));
  };

  it("says a try failed, not which part was wrong, and lets the person try again", async () => {
    signedIn = null;
    open("/login");
    await fillIn("wrong-password");
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "That email or password isn't right.",
    );
    expect(screen.getByLabelText("Password")).toHaveFocus();
    await userEvent.clear(screen.getByLabelText("Password"));
    await userEvent.type(screen.getByLabelText("Password"), "right-password{Enter}");
    await heading("People");
  });

  it("says so when the API doesn't answer", async () => {
    signedIn = null;
    instead["POST /auth/sign-in/email"] = () => {
      throw new TypeError("Failed to fetch");
    };
    open("/login");
    await fillIn("right-password");
    expect(await screen.findByRole("alert")).toHaveTextContent("Groundwork isn't answering.");
  });

  it("asks people without a session to sign in, then opens the page they wanted", async () => {
    signedIn = null;
    const router = open("/playbook");
    await button("Sign in");
    expect(screen.queryByText(/session has ended/)).not.toBeInTheDocument();
    await fillIn("right-password");
    await heading("Playbook");
    expect(router.state.location.pathname).toBe("/playbook");
  });

  it.each(["https://evil.example/x", "//evil.example/x", "/\\evil.example/x"])(
    "goes home instead of to another site: %s",
    async (target) => {
      signedIn = null;
      const router = open(`/login?redirect=${encodeURIComponent(target)}`);
      await fillIn("right-password");
      await heading("People");
      expect(router.state.location.pathname).toBe("/people");
    },
  );

  it("skips the login page for someone who is signed in", async () => {
    open("/login");
    await heading("People");
  });

  it("goes back to login when the session ends during work, and says why", async () => {
    const router = open("/people");
    await screen.findByText("mia@firm.test");
    signedIn = null;
    await userEvent.click(await button("Remove Mia as manager of Jo"));
    expect(await screen.findByText(/Your session has ended/)).toBeVisible();
    expect(router.state.location.search).toEqual({ redirect: "/people", ended: true });
    await fillIn("right-password");
    await heading("People");
  });

  it("signs out, and says so when that didn't work", async () => {
    open("/people");
    instead["POST /auth/sign-out"] = refuse(500, "internal_error");
    await userEvent.click(await button("Sign out"));
    expect(await screen.findByRole("alert")).toHaveTextContent("You are still signed in");
    instead = {};
    await userEvent.click(await button("Sign out"));
    await button("Sign in");
    expect(signedIn).toBeNull();
    expect(screen.queryByText(/session has ended/)).not.toBeInTheDocument();
  });
});

describe("navigation", () => {
  const roles = Object.keys(NAVIGATION) as Role[];
  const paths = [...new Set(roles.flatMap((role) => NAVIGATION[role].map(({ to }) => to)))];

  it.each(roles)("shows a %s their own pages, and opens no others", async (role) => {
    signedIn = role;
    const own: string[] = NAVIGATION[role].map(({ to }) => to);
    for (const path of paths) {
      const router = open(path);
      const nav = await screen.findByRole("navigation", { name: "Main" });
      expect(
        within(nav)
          .getAllByRole("link")
          .map((link) => link.getAttribute("href")),
      ).toEqual(own);
      const lands = own.includes(path) ? path : own[0];
      await waitFor(() => expect(router.state.location.pathname).toBe(lands));
      cleanup();
    }
  });

  it("moves the focus to the heading of the page that opens", async () => {
    open("/people");
    await userEvent.click(await screen.findByRole("link", { name: "Playbook" }));
    await waitFor(async () => expect(await heading("Playbook")).toHaveFocus());
    expect(document.title).toBe("Playbook · Groundwork");
  });

  it("says so when a page doesn't exist or can't open", async () => {
    open("/nowhere");
    await heading("There is no page at this address");
    instead["GET /me"] = refuse(500, "internal_error");
    open("/people");
    await heading("This page couldn't open");
    instead = {};
    await userEvent.click(await button("Try again"));
    await heading("People");
  });
});

describe("the people page", () => {
  const row = async (name: string) =>
    within(
      (await screen.findByRole("rowheader", { name })).closest("tr") ??
        expect.fail(`no row for ${name}`),
    );

  it("lists everyone with their role and managers, and no way to delete yourself", async () => {
    open("/people");
    expect((await row("Jo")).getByText("Mia")).toBeVisible();
    expect((await row("Mia")).getByText("Manager")).toBeVisible();
    expect((await row("Ada")).getByText("You")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Delete Ada" })).not.toBeInTheDocument();
  });

  it("adds a person, and shows a taken email at its field", async () => {
    open("/people");
    await userEvent.click(await button("Add a person"));
    const dialog = within(await screen.findByRole("dialog", { name: "Add a person" }));
    await userEvent.type(dialog.getByLabelText("Name"), "Nia");
    await userEvent.type(dialog.getByLabelText("Email"), "nia@firm.test");
    await userEvent.selectOptions(dialog.getByLabelText("Role"), "Manager");
    await userEvent.type(dialog.getByLabelText(/First password/), "long-enough-password");
    instead["POST /admin/users"] = refuse(409, "email_taken");
    await userEvent.click(dialog.getByRole("button", { name: "Add" }));
    const email = dialog.getByLabelText("Email");
    await waitFor(() =>
      expect(email).toHaveAccessibleDescription("Someone with this email already has an account."),
    );
    expect(email).toHaveFocus();
    instead["POST /admin/users"] = refuse(422, "invalid_input", ["password"]);
    await userEvent.click(dialog.getByRole("button", { name: "Add" }));
    await waitFor(() =>
      expect(dialog.getByLabelText(/First password/)).toHaveAccessibleDescription(
        "Use 12 to 128 characters.",
      ),
    );
    instead = {};
    await userEvent.click(dialog.getByRole("button", { name: "Add" }));
    await waitFor(() => expect(screen.getByText("Nia was added.")).toHaveFocus());
    expect((await row("Nia")).getByText("Manager")).toBeVisible();
  });

  it("deletes a person only after their name is typed", async () => {
    open("/people");
    await userEvent.click(await button("Delete Jo"));
    const dialog = within(await screen.findByRole("dialog", { name: "Delete Jo?" }));
    expect(dialog.getByText(/It can't be undone/)).toBeVisible();
    const confirm = dialog.getByRole("button", { name: "Delete everything" });
    const name = dialog.getByLabelText("Type Jo to confirm");
    await userEvent.type(name, "Mia{Enter}");
    expect(confirm).toBeDisabled();
    await userEvent.clear(name);
    await userEvent.type(name, "Jo");
    instead["DELETE /admin/users/jo"] = refuse(500, "internal_error");
    await userEvent.click(confirm);
    expect(await dialog.findByRole("alert")).toHaveTextContent("Something went wrong");
    instead = {};
    await userEvent.click(confirm);
    await waitFor(() => expect(screen.getByText(/^Jo was deleted/)).toHaveFocus());
    await waitFor(() =>
      expect(screen.queryByRole("rowheader", { name: "Jo" })).not.toBeInTheDocument(),
    );
    expect(requests.filter((r) => r === "DELETE /admin/users/jo")).toHaveLength(2);
  });

  it("does nothing when deleting is cancelled, and returns to the button", async () => {
    open("/people");
    await userEvent.click(await button("Delete Jo"));
    await userEvent.type(await screen.findByLabelText("Type Jo to confirm"), "Jo");
    await userEvent.keyboard("{Escape}");
    await waitFor(async () => expect(await button("Delete Jo")).toHaveFocus());
    expect(requests.some((r) => r.startsWith("DELETE"))).toBe(false);
  });

  it("assigns a manager and ends an assignment", async () => {
    open("/people");
    await userEvent.click(await button("Assign a manager to Jo"));
    const dialog = within(await screen.findByRole("dialog", { name: "Assign Jo" }));
    const manager = dialog.getByLabelText("Manager");
    expect(
      within(manager)
        .getAllByRole("option")
        .map((o) => o.textContent),
    ).toEqual(["Max"]);
    await userEvent.click(dialog.getByRole("button", { name: "Assign" }));
    await waitFor(() => expect(screen.getByText("Max now manages Jo.")).toHaveFocus());
    expect(await button("Remove Max as manager of Jo")).toBeVisible();
    // Both managers are assigned now, so there is nobody left to choose.
    expect(screen.queryByRole("button", { name: "Assign a manager to Jo" })).toBeNull();

    await userEvent.click(await button("Remove Mia as manager of Jo"));
    expect(await screen.findByText(/^Mia no longer manages Jo/)).toHaveFocus();
    await waitFor(() =>
      expect(screen.queryByRole("button", { name: "Remove Mia as manager of Jo" })).toBeNull(),
    );
    expect(requests).toContain("DELETE /admin/assignments/mia/jo");
  });

  it("says so when an assignment couldn't be ended", async () => {
    open("/people");
    instead["DELETE /admin/assignments/mia/jo"] = refuse(500, "internal_error");
    await userEvent.click(await button("Remove Mia as manager of Jo"));
    expect(await screen.findByRole("alert")).toHaveTextContent("Something went wrong");
    expect((await row("Jo")).getByText("Mia")).toBeVisible();
  });
});
