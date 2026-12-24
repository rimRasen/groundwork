/** Every way a save can go wrong, against a pretend API and a clock the tests move. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/api";
import { createAutosave, type Draft, SAVE_AFTER_MS } from "./autosave";
import type { ItemState } from "./work-items";

const text = (body: string, aiAssisted = false): Draft => ({
  content: { to: { type: "client", client: "TWB", name: "" }, subject: "", body, attachments: [] },
  aiAssisted,
});

/** What the pretend API holds. */
let stored: Draft;
let state: ItemState;
let saves: string[];
let loads: number;
/** Every stored text is a version of its own, also when a test stores it. */
let versions: Draft[];
const version = () => {
  if (versions.at(-1) !== stored) versions.push(stored);
  return `version ${versions.length}`;
};
/** Set by tests: what happens to the next request of a kind, before or instead of its work. */
let onLoad: (() => Promise<void>) | undefined;
let onSave: ((work: () => void) => Promise<void>) | undefined;
let kept: Map<string, string>;
let started: ReturnType<typeof createAutosave>[] = [];

const fails = (code: string, fields?: string[]) => async () => {
  throw new ApiError(code, fields);
};
/** A request that waits until the test lets it go on. */
function gate() {
  let open = () => {};
  const opened = new Promise<void>((resolve) => {
    open = resolve;
  });
  return { open: () => open(), opened };
}

function start(
  options: { opened?: Draft; storage?: Pick<Storage, "getItem" | "setItem" | "removeItem"> } = {},
) {
  const autosave = createAutosave({
    opened: { draft: options.opened ?? stored, state, updatedAt: version() },
    load: async () => {
      loads++;
      await onLoad?.();
      return { draft: stored, state, updatedAt: version() };
    },
    save: async (draft, basedOn) => {
      const work = () => {
        if (state === "submitted") throw new ApiError("already_submitted");
        if (basedOn !== version()) throw new ApiError("changed_elsewhere");
        stored = { ...draft };
        state = "draft";
        saves.push(draft.content.body);
      };
      await (onSave ? onSave(work) : work());
      return { updatedAt: version() };
    },
    copyKey: "copy",
    storage: options.storage ?? {
      getItem: (key) => kept.get(key) ?? null,
      setItem: (key, value) => void kept.set(key, value),
      removeItem: (key) => void kept.delete(key),
    },
  });
  autosave.start();
  started.push(autosave);
  return autosave;
}
const wait = (ms = SAVE_AFTER_MS) => vi.advanceTimersByTimeAsync(ms);
const settle = () => wait(0);

beforeEach(() => {
  vi.useFakeTimers();
  stored = text("first");
  state = "draft";
  saves = [];
  loads = 0;
  versions = [];
  onLoad = undefined;
  onSave = undefined;
  kept = new Map();
});
afterEach(() => {
  for (const autosave of started) autosave.stop();
  started = [];
  vi.useRealTimers();
});

describe("autosave", () => {
  it("saves a moment after a change, says so, and keeps no copy afterwards", async () => {
    const autosave = start();
    expect(autosave.read().status).toBe("saved");
    autosave.change(text("second"));
    expect(autosave.read().status).toBe("waiting");
    expect(kept.size).toBe(1);
    await wait();
    expect(saves).toEqual(["second"]);
    expect(autosave.read().status).toBe("saved");
    expect(autosave.isSafe()).toBe(true);
    expect(kept.size).toBe(0);
  });

  it("doesn't read the email before it saves", async () => {
    const autosave = start();
    for (const body of ["second", "third"]) {
      autosave.change(text(body));
      await wait();
    }
    expect(saves).toEqual(["second", "third"]);
    expect(loads).toBe(0);
  });

  it("saves during steady typing, not only after a pause", async () => {
    const autosave = start();
    for (let i = 1; i <= 10; i++) {
      autosave.change(text(`typed ${i}`));
      await wait(SAVE_AFTER_MS / 5);
    }
    expect(saves.length).toBeGreaterThanOrEqual(1);
    await wait();
    expect(stored.content.body).toBe("typed 10");
  });

  it("sends one save at a time, so a slow one can't overwrite a newer one", async () => {
    const slow = gate();
    onSave = async (work) => {
      await slow.opened;
      work();
    };
    const autosave = start();
    autosave.change(text("older"));
    await wait();
    autosave.change(text("newer"));
    await wait(SAVE_AFTER_MS * 5);
    expect(saves).toEqual([]);
    expect(autosave.read().status).toBe("saving");
    slow.open();
    await settle();
    expect(autosave.read().status).toBe("waiting");
    expect(autosave.read().draft.content.body).toBe("newer");
    await wait();
    expect(saves).toEqual(["older", "newer"]);
    expect(autosave.read().status).toBe("saved");
  });

  it("keeps trying after a failed save, less and less often, and at once when asked", async () => {
    onSave = fails("unreachable");
    const autosave = start();
    autosave.change(text("second"));
    await wait();
    expect(autosave.read()).toMatchObject({ status: "failed", error: { code: "unreachable" } });
    expect(autosave.isSafe()).toBe(false);
    autosave.change(text("third"));
    expect(autosave.read().status).toBe("failed");
    onSave = undefined;
    await wait(2_000);
    expect(stored.content.body).toBe("third");
    expect(autosave.read().status).toBe("saved");

    onSave = fails("internal_error");
    autosave.change(text("fourth"));
    await wait();
    onSave = undefined;
    autosave.look();
    await settle();
    expect(stored.content.body).toBe("fourth");
  });

  it("recognizes its own save when only the answer got lost", async () => {
    onSave = async (work) => {
      work();
      throw new ApiError("unreachable");
    };
    const autosave = start();
    autosave.change(text("second"));
    await wait();
    autosave.change(text("third"));
    onSave = undefined;
    await wait(2_000);
    expect(autosave.read().status).toBe("saved");
    expect(saves).toEqual(["second", "third"]);
  });

  it("stops at text the API refuses, names the field, and goes on once it is changed", async () => {
    onSave = fails("invalid_input", ["content.body"]);
    const autosave = start();
    autosave.change(text("too long"));
    await wait();
    expect(autosave.read()).toMatchObject({
      status: "refused",
      error: { fields: ["content.body"] },
    });
    expect(autosave.read().draft.content.body).toBe("too long");
    onSave = undefined;
    autosave.change(text("shorter"));
    await wait();
    expect(saves).toEqual(["shorter"]);
  });

  it("saves the tick for other AI tools too", async () => {
    const autosave = start();
    autosave.change(text("first", true));
    await wait();
    expect(stored.aiAssisted).toBe(true);
  });

  it("shows a checked email as checked until its text changes", async () => {
    state = "checked";
    const autosave = start();
    expect(autosave.read().state).toBe("checked");
    autosave.change(text("second"));
    await wait();
    expect(autosave.read().state).toBe("draft");
  });
});

describe("a save whose answer got lost", () => {
  it("sends the newest text again when the lost one turns up late", async () => {
    let arrive = () => {};
    onSave = async (work) => {
      arrive = work;
      throw new ApiError("unreachable");
    };
    const autosave = start();
    autosave.change(text("second"));
    await wait();
    onSave = undefined;
    autosave.change(text("third"));
    await wait(2_000);
    expect(stored.content.body).toBe("third");
    expect(arrive).toThrow("changed_elsewhere");
    autosave.look();
    await settle();
    expect(stored.content.body).toBe("third");
    expect(autosave.read()).toMatchObject({ status: "saved", updated: false });
  });
});

describe("a session that ends", () => {
  it("keeps the text in this tab, and brings it back after signing in", async () => {
    onSave = fails("not_signed_in");
    const before = start();
    before.change(text("typed after the session ended"));
    await wait();
    expect(before.read()).toMatchObject({ status: "signed_out", kept: true });
    before.change(text("and a little more"));
    before.stop();

    onSave = undefined;
    const after = start();
    expect(after.read()).toMatchObject({ status: "waiting", restored: true });
    expect(after.read().draft.content.body).toBe("and a little more");
    await wait();
    expect(stored.content.body).toBe("and a little more");
    expect(kept.size).toBe(0);
  });

  it("saves as soon as someone looks again and the session is back", async () => {
    onSave = fails("not_signed_in");
    const autosave = start();
    autosave.change(text("second"));
    await wait();
    onSave = undefined;
    autosave.look();
    await settle();
    expect(stored.content.body).toBe("second");
  });

  it("doesn't promise a copy that the browser refused to keep", async () => {
    onSave = fails("not_signed_in");
    const autosave = start({
      storage: {
        getItem: () => null,
        setItem: () => {
          throw new DOMException("full", "QuotaExceededError");
        },
        removeItem: () => {},
      },
    });
    autosave.change(text("second"));
    await wait();
    expect(autosave.read()).toMatchObject({ status: "signed_out", kept: false });
  });

  it("ignores a kept copy it can't read", () => {
    kept.set("copy", '{"draft":{"content":null}}');
    expect(start().read()).toMatchObject({ status: "saved", restored: false });
  });
});

describe("the same email open twice", () => {
  it("doesn't overwrite what the other one saved, and saves nothing until asked", async () => {
    const autosave = start();
    stored = text("from the other tab");
    autosave.change(text("from this tab"));
    await wait();
    expect(autosave.read()).toMatchObject({
      status: "conflict",
      other: text("from the other tab"),
      draft: text("from this tab"),
    });
    autosave.change(text("from this tab, more"));
    await wait(60_000);
    expect(saves).toEqual([]);
    expect(kept.size).toBe(1);

    autosave.keepMine();
    await settle();
    expect(stored.content.body).toBe("from this tab, more");
    expect(autosave.read().status).toBe("saved");
  });

  it("takes the other version when asked", async () => {
    const autosave = start();
    stored = text("from the other tab");
    autosave.change(text("from this tab"));
    await wait();
    autosave.takeOther();
    expect(autosave.read()).toMatchObject({ status: "saved", draft: text("from the other tab") });
    expect(kept.size).toBe(0);
    await wait(60_000);
    expect(saves).toEqual([]);
  });

  it("asks again when the other one saved once more in the meantime", async () => {
    const autosave = start();
    stored = text("other 1");
    autosave.change(text("mine"));
    await wait();
    stored = text("other 2");
    autosave.keepMine();
    await settle();
    expect(autosave.read()).toMatchObject({ status: "conflict", other: text("other 2") });
    expect(saves).toEqual([]);
  });

  it("shows the newer text when nothing was typed here", async () => {
    const autosave = start();
    stored = text("from the other tab");
    autosave.look();
    await settle();
    expect(autosave.read()).toMatchObject({
      status: "saved",
      updated: true,
      draft: text("from the other tab"),
    });
    expect(saves).toEqual([]);
  });

  it("doesn't take the other text over something typed while it was looking", async () => {
    const slow = gate();
    onLoad = () => slow.opened;
    const autosave = start();
    stored = text("from the other tab");
    autosave.look();
    autosave.change(text("typed meanwhile"));
    expect(autosave.read().status).toBe("waiting");
    slow.open();
    await settle();
    expect(autosave.read()).toMatchObject({
      status: "conflict",
      draft: text("typed meanwhile"),
    });
  });

  it("notices another tab that saves in the same moment", async () => {
    const [one, two] = [start(), start()];
    one.change(text("one"));
    two.change(text("two"));
    await wait();
    expect(saves).toEqual(["one"]);
    expect(one.read().status).toBe("saved");
    expect(two.read()).toMatchObject({ status: "conflict", other: text("one") });
  });

  it("goes on when the other one saved the same text, or put the old one back", async () => {
    const autosave = start();
    stored = text("first");
    autosave.change(text("second"));
    await wait();
    expect(saves).toEqual(["second"]);
    stored = text("third");
    autosave.change(text("third"));
    await wait();
    expect(autosave.read().status).toBe("saved");
    expect(saves).toEqual(["second"]);
  });

  it("tries again later when it can't read what the other one saved", async () => {
    const autosave = start();
    stored = text("from the other tab");
    onLoad = fails("unreachable");
    autosave.change(text("from this tab"));
    await wait();
    expect(autosave.read()).toMatchObject({ status: "failed", error: { code: "unreachable" } });
    onLoad = undefined;
    await wait(2_000);
    expect(autosave.read().status).toBe("conflict");
    expect(saves).toEqual([]);
  });

  it("asks when a copy kept in this tab and the saved text both changed", () => {
    kept.set("copy", JSON.stringify({ draft: text("mine"), saved: text("first"), sent: [] }));
    stored = text("from the other tab");
    expect(start().read()).toMatchObject({
      status: "conflict",
      draft: text("mine"),
      other: text("from the other tab"),
    });
  });

  it("stops when the email was submitted elsewhere, and still has the unsaved text", async () => {
    const autosave = start();
    state = "submitted";
    autosave.change(text("too late"));
    await wait();
    expect(autosave.read()).toMatchObject({
      status: "locked",
      state: "submitted",
      saved: text("first"),
      draft: text("too late"),
    });
    expect(autosave.isSafe()).toBe(false);
    autosave.discard();
    expect(autosave.isSafe()).toBe(true);
    expect(autosave.read().draft).toEqual(text("first"));
    expect(kept.size).toBe(0);
  });

  it.each(["work_item_not_found", "forbidden"])("stops when it is gone: %s", async (code) => {
    onSave = fails(code);
    const autosave = start();
    autosave.change(text("second"));
    await wait(60_000);
    expect(autosave.read()).toMatchObject({ status: "gone", error: { code } });
    expect(autosave.isSafe()).toBe(false);
  });
});

describe("leaving the page", () => {
  it("saves everything first, also what is typed during a save", async () => {
    const slow = gate();
    onSave = async (work) => {
      await slow.opened;
      work();
    };
    const autosave = start();
    autosave.change(text("second"));
    const done = autosave.saveNow();
    await settle();
    autosave.change(text("third"));
    slow.open();
    expect(await done).toBe(true);
    expect(stored.content.body).toBe("third");
  });

  it("answers no when the text can't be saved", async () => {
    onSave = fails("unreachable");
    const autosave = start();
    autosave.change(text("second"));
    expect(await autosave.saveNow()).toBe(false);
  });

  it("forgets unsaved text only when asked, and saves again after the next change", async () => {
    onSave = fails("unreachable");
    const autosave = start();
    autosave.change(text("second"));
    await wait();
    autosave.leave();
    expect(autosave.isSafe()).toBe(true);
    expect(kept.size).toBe(0);
    onSave = undefined;
    await wait(60_000);
    expect(saves).toEqual([]);
    // Signing out failed, so the page is still open.
    autosave.change(text("third"));
    expect(autosave.isSafe()).toBe(false);
    await wait();
    expect(saves).toEqual(["third"]);
  });
});
