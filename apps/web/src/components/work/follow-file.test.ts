import type { SheetChoice } from "@groundwork/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/api";
import { createFollowing, type Hold, LOOK_EVERY_MS, QUIET_LOOKS } from "./follow-file";

/** The parts of an .xlsx that say whether it is whole: how a zip file begins and ends. */
const xlsx = (text: string) => `PK\x03\x04${text}PK\x05\x06${"\0".repeat(18)}`;
const V1 = "2026-12-08T09:00:00.000Z";

/** A file on a disk: other programs change it, and the page only has a handle. */
let disk: { text: string; modified: number } | undefined;
let refusesToRead: string | undefined;
let refusesHandle: string | undefined;
let clock: number;
const save = (text: string) => {
  disk = { text, modified: ++clock };
};
const handle = {
  name: "C-2.xlsx",
  getFile: async () => {
    if (refusesHandle) throw new DOMException("", refusesHandle);
    if (!disk) throw new DOMException("", "NotFoundError");
    const { text, modified } = disk;
    const file = new File([text], "C-2.xlsx", { lastModified: modified });
    const refusal = refusesToRead;
    if (refusal) file.arrayBuffer = () => Promise.reject(new DOMException("", refusal));
    return file;
  },
};

/** What the API got, and what it answers. */
let sent: {
  text: string;
  updatedAt: string;
  evenIfOtherReference: boolean;
  answers?: SheetChoice[];
}[];
let answers: () => Promise<{ updatedAt: string }>;
let hold: Hold;
let readAgain: ReturnType<typeof vi.fn<() => Promise<void>>>;
let version: number;
const stops: (() => void)[] = [];
const stamp = (n: number) => new Date(Date.parse(V1) + n).toISOString();
const refuse = (code: string, details: Partial<ApiError> = {}) => {
  answers = () => Promise.reject(Object.assign(new ApiError(code), details));
};
const accept = () => {
  answers = async () => ({ updatedAt: stamp(++version) });
};

async function start() {
  save(xlsx("one"));
  const taken = await handle.getFile();
  const following = createFollowing({
    ...{ handle, taken, bytes: new Uint8Array(await taken.arrayBuffer()), updatedAt: V1 },
    send: async (file, options) => {
      sent.push({ text: await file.text(), ...options });
      return answers();
    },
  });
  const stop = following.watch({ hold: () => hold, readAgain });
  stops.push(stop);
  await looks(1);
  return { following, stop, trouble: () => following.read().trouble?.kind };
}
const looks = (count: number) => vi.advanceTimersByTimeAsync(count * LOOK_EVERY_MS);
const see = (state: "visible" | "hidden") => {
  vi.spyOn(document, "visibilityState", "get").mockReturnValue(state);
  document.dispatchEvent(new Event("visibilitychange"));
};

beforeEach(() => {
  vi.useFakeTimers();
  clock = 1_000;
  version = 0;
  sent = [];
  hold = undefined;
  refusesToRead = undefined;
  refusesHandle = undefined;
  readAgain = vi.fn(async () => {});
  accept();
});
afterEach(() => {
  for (const stop of stops.splice(0)) stop();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("a file that is followed", () => {
  it("sends each save once, on the version before it, and then reads the work again", async () => {
    const { following } = await start();
    await looks(3);
    expect(sent).toEqual([]);
    save(xlsx("two"));
    await looks(3);
    expect(sent).toEqual([{ text: xlsx("two"), updatedAt: V1, evenIfOtherReference: false }]);
    expect(readAgain).toHaveBeenCalledTimes(1);
    save(xlsx("three"));
    await looks(1);
    expect(sent[1]).toMatchObject({ text: xlsx("three"), updatedAt: stamp(1) });
    expect(following.read()).toMatchObject({ name: "C-2.xlsx", trouble: undefined });
  });

  it("notices a save whose date is older: a copy keeps the date of its original", async () => {
    await start();
    disk = { text: xlsx("copy"), modified: 5 };
    await looks(1);
    expect(sent).toHaveLength(1);
  });

  it("doesn't send the same content again", async () => {
    const { trouble } = await start();
    save(xlsx("one"));
    await looks(2);
    expect(sent).toEqual([]);
    expect(trouble()).toBeUndefined();
  });

  it("doesn't look while the tab is hidden, and looks at once when it is seen again", async () => {
    await start();
    see("hidden");
    save(xlsx("two"));
    await looks(5);
    expect(sent).toEqual([]);
    see("visible");
    await vi.advanceTimersByTimeAsync(0);
    expect(sent).toHaveLength(1);
  });

  it("doesn't look while its page is closed, and goes on when it is opened again", async () => {
    const { following, stop } = await start();
    stop();
    save(xlsx("two"));
    await looks(5);
    expect(sent).toEqual([]);
    stops.push(following.watch({ hold: () => undefined, readAgain }));
    await vi.advanceTimersByTimeAsync(0);
    expect(sent).toHaveLength(1);
  });
});

describe("a file that can't be taken", () => {
  it.each([
    ["half written", () => save("PK\x03\x04 the first ha"), "refused"],
    [
      "locked",
      () => {
        save(xlsx("two"));
        refusesToRead = "NotReadableError";
      },
      "unreadable",
    ],
    [
      "swapped or gone",
      () => {
        disk = undefined;
      },
      "missing",
    ],
  ] as const)("is tried again quietly before anything is said: %s", async (_, change, kind) => {
    const { trouble } = await start();
    refuse("not_an_xlsx_file");
    change();
    await looks(QUIET_LOOKS);
    expect(trouble()).toBeUndefined();
    expect(sent).toEqual([]);
    await looks(1);
    expect(trouble()).toBe(kind);
    // The page goes on following.
    refusesToRead = undefined;
    accept();
    save(xlsx("three"));
    await looks(1);
    expect(trouble()).toBeUndefined();
    expect(sent.at(-1)?.text).toBe(xlsx("three"));
  });

  it("says nothing about a file that was away only for a moment", async () => {
    const { trouble } = await start();
    const before = disk;
    disk = undefined;
    await looks(QUIET_LOOKS + 2);
    expect(trouble()).toBe("missing");
    disk = before;
    await looks(1);
    expect(trouble()).toBeUndefined();
    expect(sent).toEqual([]);
  });

  it("says why a save was refused, sends it only once, and goes on", async () => {
    const { following, trouble } = await start();
    refuse("not_the_template", { issues: [{ problem: "number_expected", cell: "C10" }] });
    save(xlsx("broken"));
    await looks(3);
    save(xlsx("broken"));
    await looks(3);
    expect(sent).toHaveLength(1);
    expect(following.read().trouble).toMatchObject({
      kind: "refused",
      error: { code: "not_the_template" },
    });
    // Back to what Groundwork has.
    save(xlsx("one"));
    await looks(1);
    expect(trouble()).toBeUndefined();
    accept();
    save(xlsx("fixed"));
    await looks(1);
    expect(sent.at(-1)).toMatchObject({ text: xlsx("fixed"), updatedAt: V1 });
  });

  it("doesn't send a file that is too large", async () => {
    const { following } = await start();
    save(xlsx("x".repeat(2 * 1024 * 1024)));
    await looks(1);
    expect(sent).toEqual([]);
    expect(following.read().trouble).toMatchObject({ error: { code: "file_too_large" } });
  });

  it("tries again by itself when Groundwork doesn't answer", async () => {
    const { trouble } = await start();
    refuse("unreachable");
    save(xlsx("two"));
    await looks(1);
    expect(trouble()).toBe("refused");
    accept();
    await looks(1);
    expect(trouble()).toBeUndefined();
    expect(sent).toHaveLength(2);
  });
});

describe("a file with another reference", () => {
  const references = { now: "C-2", uploaded: "E-1" };
  it("asks, and replaces only the file it asked about", async () => {
    const { following, trouble } = await start();
    refuse("other_reference", { references });
    save(xlsx("E-1"));
    await looks(3);
    expect(sent).toHaveLength(1);
    expect(following.read().trouble).toMatchObject({ kind: "other", error: { references } });
    // Saved again between the question and the answer: that is another file.
    save(xlsx("F-1"));
    await following.takeAnyway();
    expect(sent.at(-1)).toMatchObject({ text: xlsx("F-1"), evenIfOtherReference: false });
    expect(trouble()).toBe("other");
    accept();
    await following.takeAnyway();
    expect(sent.at(-1)).toMatchObject({ text: xlsx("F-1"), evenIfOtherReference: true });
    expect(trouble()).toBeUndefined();
  });
});

describe("when following ends", () => {
  it.each([
    ["changed_elsewhere", "elsewhere"],
    ["already_submitted", "locked"],
    ["work_item_closed", "locked"],
    ["work_item_not_found", "stopped"],
    ["not_signed_in", "stopped"],
  ])("it never sends anything again: %s", async (code, ended) => {
    const { following } = await start();
    refuse(code);
    save(xlsx("two"));
    await looks(1);
    expect(following.read().ended).toBe(ended);
    // The page finds out how things are now.
    expect(readAgain).toHaveBeenCalledTimes(1);
    save(xlsx("three"));
    await looks(3);
    expect(sent).toHaveLength(1);
  });

  it("does so when the page finds another version, but not for its own", async () => {
    const { following } = await start();
    save(xlsx("two"));
    await looks(1);
    following.sees(stamp(1));
    expect(following.read().ended).toBeUndefined();
    following.sees(stamp(9));
    expect(following.read().ended).toBe("elsewhere");
  });

  it("doesn't mistake its own version for another one before the answer is here", async () => {
    const { following } = await start();
    let arrive = (_: { updatedAt: string }) => {};
    answers = () => new Promise((resolve) => (arrive = resolve));
    save(xlsx("two"));
    await looks(1);
    following.sees(stamp(5));
    expect(following.read().ended).toBeUndefined();
    arrive({ updatedAt: stamp(5) });
    await looks(1);
    expect(following.read().ended).toBeUndefined();
  });

  it("does so when the browser takes the permission back", async () => {
    const { following } = await start();
    refusesHandle = "NotAllowedError";
    await looks(1);
    expect(following.read().ended).toBe("notAllowed");
  });

  it("does so when the junior stops it, also while a save is on its way", async () => {
    const { following } = await start();
    save(xlsx("two"));
    refuse("unreachable");
    await looks(1);
    following.end("stopped");
    accept();
    await looks(3);
    expect(sent).toHaveLength(1);
    expect(following.read()).toMatchObject({ ended: "stopped", trouble: undefined });
  });
});

describe("while the junior is in the middle of something", () => {
  it("waits, and comes in as soon as they are done", async () => {
    const { trouble } = await start();
    hold = "busy";
    save(xlsx("two"));
    await looks(3);
    expect(sent).toEqual([]);
    expect(trouble()).toBe("waits");
    hold = undefined;
    await looks(1);
    expect(sent).toHaveLength(1);
    expect(trouble()).toBeUndefined();
  });

  it("says nothing about a save that changed nothing", async () => {
    const { trouble } = await start();
    hold = "busy";
    save(xlsx("one"));
    await looks(2);
    expect(trouble()).toBeUndefined();
  });

  it("waits for a decision when their own marks would go", async () => {
    const { following, trouble } = await start();
    hold = "marks";
    save(xlsx("two"));
    await looks(3);
    expect(trouble()).toBe("marks");
    await following.takeAnyway();
    expect(sent).toHaveLength(1);
    expect(trouble()).toBeUndefined();
  });
});

describe("before a check or a submit", () => {
  const settled = async (promise: Promise<unknown>) => {
    const result = promise.then(
      (value) => value,
      (error) => (error as ApiError).code,
    );
    await vi.advanceTimersByTimeAsync(LOOK_EVERY_MS - 1);
    return result;
  };

  it("takes the newest save first, also while the check counts as busy", async () => {
    const { following } = await start();
    expect(await settled(following.settle("check"))).toBe(V1);
    hold = "busy";
    save(xlsx("two"));
    expect(await settled(following.settle("check"))).toBe(stamp(1));
    expect(sent).toHaveLength(1);
  });

  it("submits nothing that the junior hasn't seen", async () => {
    const { following } = await start();
    hold = "busy";
    expect(await settled(following.settle("submit"))).toBe(V1);
    save(xlsx("two"));
    expect(await settled(following.settle("submit"))).toBe("newer_save_waits");
    expect(sent).toEqual([]);
  });

  it("waits a moment for a file that is just being written", async () => {
    const { following } = await start();
    save("PK\x03\x04 half");
    const check = following.settle("check");
    await vi.advanceTimersByTimeAsync(100);
    save(xlsx("two"));
    expect(await settled(check)).toBe(stamp(1));
  });

  it.each(["refused", "marks"])("does nothing without the newest save: %s", async (why) => {
    const { following } = await start();
    if (why === "refused") refuse("not_the_template");
    else hold = "marks";
    save(xlsx("two"));
    expect(await settled(following.settle("check"))).toBe("newest_save_missing");
    following.end("stopped");
    expect(await settled(following.settle("check"))).toBeUndefined();
  });

  it("goes on when the file is gone: its last save is here", async () => {
    const { following } = await start();
    disk = undefined;
    expect(await settled(following.settle("submit"))).toBe(V1);
  });

  it("says so when the work was changed elsewhere", async () => {
    const { following } = await start();
    refuse("changed_elsewhere");
    save(xlsx("two"));
    expect(await settled(following.settle("check"))).toBe("changed_elsewhere");
  });
});

describe("a save that isn't clear", () => {
  const unclear = { questions: [], around: [] };
  const about = (cell: string): SheetChoice => ({ about: "title", wants: "label", cells: [cell] });
  const asked = async () => {
    const started = await start();
    refuse("sheet_unclear", { unclear });
    save(xlsx("two"));
    await looks(1);
    expect(started.trouble()).toBe("asks");
    return started;
  };

  it("is asked about once, and nothing is checked or submitted meanwhile", async () => {
    const { following } = await asked();
    await looks(3);
    expect(sent).toHaveLength(1);
    expect(readAgain).not.toHaveBeenCalled();
    await expect(following.settle("check")).rejects.toMatchObject({ code: "newest_save_missing" });
  });

  it("is sent again with every answer, until nothing is open", async () => {
    const { following, trouble } = await asked();
    await expect(following.answer([about("A2")])).rejects.toMatchObject({ code: "sheet_unclear" });
    expect(following.read().trouble).toMatchObject({ answers: [about("A2")] });
    accept();
    await following.answer([about("A2"), about("A3")]);
    expect(trouble()).toBeUndefined();
    expect(sent.map(({ answers }) => answers)).toEqual([
      ...[undefined, [about("A2")], [about("A2"), about("A3")]],
    ]);
    expect(readAgain).toHaveBeenCalledOnce();
  });

  it("keeps its question when an answer doesn't fit", async () => {
    const { following, trouble } = await asked();
    refuse("invalid_input", { fields: ["answers"] });
    await expect(following.answer([about("J9")])).rejects.toMatchObject({ code: "invalid_input" });
    expect(trouble()).toBe("asks");
    await looks(2);
    expect([trouble(), sent.length]).toEqual(["asks", 2]);
  });

  it("gets no answers that were about the save before", async () => {
    const { following } = await asked();
    save(xlsx("three"));
    await expect(following.answer([about("A2")])).rejects.toMatchObject({ code: "sheet_unclear" });
    expect(sent.at(-1)).not.toHaveProperty("answers");
    expect(following.read().trouble).toMatchObject({ answers: [] });
  });

  it("keeps the answers while the junior decides about another reference", async () => {
    const { following, trouble } = await asked();
    refuse("other_reference");
    await following.answer([about("A2")]);
    expect(trouble()).toBe("other");
    accept();
    await following.takeAnyway();
    expect(sent.at(-1)).toMatchObject({ evenIfOtherReference: true, answers: [about("A2")] });
    expect(trouble()).toBeUndefined();
  });
});
