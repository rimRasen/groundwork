/** The admin's page for the firm's words, in jsdom against a pretend API (M17.6). */
import { OUR_SETTINGS } from "@groundwork/core";
import { QueryClientProvider } from "@tanstack/react-query";
import { createMemoryHistory, RouterProvider } from "@tanstack/react-router";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { StoredWords } from "./components/sheet-words/queries";
import { createApp } from "./router";
import type { Role } from "./session";

const NOW = "2026-12-08T10:00:00.000Z";
const LATER = "2026-12-08T11:00:00.000Z";
let role: Role;
let stored: StoredWords;
let refusal: (() => Response) | undefined;
let sent: { settings: StoredWords; changedAt: string | null }[];

async function pretendApi(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const path = String(input).replace(/^\/api/, "");
  if (path === "/me") {
    return Response.json({
      ...{ user: { id: "me", name: "Me", email: "me@firm.test" }, role, textGoesTo: [] },
      organization: { id: "firm", name: "Firm" },
    });
  }
  if (path !== "/admin/sheet-words") {
    return Response.json({ people: [], items: [], juniors: [], rules: [], engagements: [] });
  }
  if (init?.method !== "PUT") return Response.json(stored);
  const body = JSON.parse(String(init.body));
  sent.push(body);
  const refused = refusal?.();
  if (refused) return refused;
  stored = { ...body.settings, changedAt: LATER, changedBy: "Me" };
  return Response.json(stored);
}
async function open(who: Role = "admin") {
  role = who;
  const history = createMemoryHistory({ initialEntries: ["/sheet-words"] });
  const { router, queryClient } = createApp(history);
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return router;
}
const user = userEvent.setup();
const save = (name = "Save for the whole firm") => user.click(screen.getByRole("button", { name }));

beforeEach(() => {
  stored = { ...OUR_SETTINGS, changedAt: null, changedBy: null };
  refusal = undefined;
  sent = [];
  vi.stubGlobal("fetch", vi.fn(pretendApi));
  vi.stubGlobal("scrollTo", vi.fn());
});
afterEach(() => vi.unstubAllGlobals());

describe("the firm's words", () => {
  it("are explained with examples, and never with the names in the code", async () => {
    await open();
    const client = await screen.findByLabelText("The client");
    expect(client).toHaveValue("Client");
    expect(client).toHaveAccessibleDescription("For example: Client, Customer");
    expect(screen.getByText(/upload.* from now on\. Earlier ones aren't read again/)).toBeVisible();
    expect(screen.getByText(/hasn't changed them/)).toBeVisible();
    expect(document.body.textContent).not.toMatch(/per_client|per_audit|trial_balance|day\.month/);
  });

  it("are saved together, on top of the version that was opened", async () => {
    await open();
    const client = await screen.findByLabelText("The client");
    await user.type(client, "{enter}Customer");
    await user.selectOptions(
      screen.getByLabelText(/write 4 March 2027/),
      "03/04/2027 (the month first)",
    );
    await user.click(screen.getByLabelText("The objective: always has to be there"));
    await user.click(screen.getByLabelText(/^My firm has standard marks/));
    await user.type(screen.getByLabelText("Mark"), "GL");
    await user.type(screen.getByLabelText("What it means"), "Agreed to the ledger");
    await user.click(screen.getByRole("button", { name: "Add one" }));
    await waitFor(() => expect(screen.getByLabelText("Your word for it")).toHaveFocus());
    await user.type(screen.getByLabelText("Your word for it"), "Sample size");
    await save();
    await waitFor(() => expect(screen.getByText(/^Saved\. These words apply/)).toHaveFocus());
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({
      changedAt: null,
      settings: {
        words: {
          parts: { client: ["Client", "Customer"] },
          ...{ dates: "month/day/year", others: { parts: { sample_size: ["Sample size"] } } },
        },
        marks: { known: [{ symbol: "GL", meaning: "Agreed to the ledger" }], exceptions: [] },
      },
    });
    expect(sent[0]?.settings.required).not.toContain("objective");
    // The next change follows on this one.
    await user.type(screen.getByLabelText("The title"), "{enter}Account");
    await save();
    await waitFor(() => expect(sent[1]?.changedAt).toBe(LATER));
  });

  it("say at the field what can't be", async () => {
    await open();
    const total = await screen.findByLabelText("The totals");
    await user.clear(total);
    await save();
    expect(total).toHaveFocus();
    expect(total).toHaveAccessibleDescription(/no workpaper can be read/);
    expect(screen.getByRole("alert")).toHaveTextContent(/Nothing was saved/);
    expect(sent).toEqual([]);
  });

  it("aren't written over what another admin saved in the meantime", async () => {
    await open();
    const client = await screen.findByLabelText("The client");
    await user.type(client, "{enter}Customer");
    refusal = () => {
      refusal = undefined;
      const words = { ...OUR_SETTINGS.words, dates: "month/day/year" as const };
      stored = { ...OUR_SETTINGS, words, changedAt: NOW, changedBy: "Ada" };
      return Response.json({ error: { code: "changed_elsewhere" } }, { status: 409 });
    };
    await save();
    const conflict = await screen.findByRole("alert");
    expect(conflict).toHaveFocus();
    expect(conflict).toHaveTextContent(
      /^Ada saved changes .*so yours aren't saved.*They changed Dates\./,
    );
    expect(client).toHaveValue("Client\nCustomer");
    await user.click(within(conflict).getByRole("button", { name: /newest version/ }));
    expect(screen.getByLabelText("The client")).toHaveValue("Client");
    expect(screen.getByLabelText(/write 4 March/)).toHaveValue("month/day/year");
    await save();
    await waitFor(() => expect(sent.at(-1)?.changedAt).toBe(NOW));
  });

  it.each(["junior", "manager"] as const)("are no page for a %s", async (who) => {
    const router = await open(who);
    await waitFor(() => expect(router.state.location.pathname).not.toBe("/sheet-words"));
    expect(screen.queryByRole("link", { name: "Workpaper words" })).toBeNull();
  });
});
