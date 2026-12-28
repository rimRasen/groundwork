/** The firm's words for its sheets through HTTP: only its admins read and change them (M17.5). */
import { OUR_SETTINGS } from "@groundwork/core";
import { afterAll, beforeAll, expect, it } from "vitest";
import { secondFirmSettings } from "../scripts/second-firm-settings.js";
import { createTestFirm, type Who } from "./firm.js";

const firm = createTestFirm("sheet-words-test");
beforeAll(() => firm.setUp());
afterAll(() => firm.tearDown());

const PATH = "/admin/sheet-words";
const read = async (who: Who = "admin") => {
  const res = await firm.call(who, "GET", PATH);
  return { status: res.status, body: (await res.json()) as Record<string, unknown> };
};
const save = async (settings: unknown, changedAt: unknown, who: Who = "admin") => {
  const res = await firm.call(who, "PUT", PATH, { settings, changedAt });
  return { status: res.status, body: (await res.json()) as Record<string, unknown> };
};

it("are those of our template until an admin saves the firm's own", async () => {
  const ours = { ...OUR_SETTINGS, changedAt: null, changedBy: null };
  expect((await read()).body).toEqual(ours);

  const settings = secondFirmSettings();
  const saved = await save(settings, null);
  expect(saved.body).toEqual({ ...settings, changedAt: expect.any(String), changedBy: "admin" });
  expect((await read()).body).toEqual(saved.body);
  // Another firm still has ours.
  expect((await read("outsider")).body).toEqual(ours);

  const fewer = { ...settings, required: [] };
  const again = await save(fewer, saved.body.changedAt);
  expect(again.body).toMatchObject({ required: [] });
  // Neither the first page nor one that never saw any words overwrites that.
  for (const old of [saved.body.changedAt, null]) {
    expect(await save(settings, old)).toEqual({
      ...{ status: 409, body: { error: { code: "changed_elsewhere" } } },
    });
  }
});

it("are refused when no sheet could be read with them", async () => {
  const { changedAt } = (await read()).body;
  const { words, ...rest } = secondFirmSettings();
  const { totals, ...parts } = words.parts;
  const res = await save({ ...rest, words: { ...words, parts } }, changedAt);
  expect(res).toMatchObject({ status: 422, body: { error: { fields: ["settings.words"] } } });
});

it.each(["junior", "manager"] as Who[])("aren't for a %s", async (who) => {
  expect((await read(who)).status).toBe(403);
  expect((await save(OUR_SETTINGS, null, who)).status).toBe(403);
});
