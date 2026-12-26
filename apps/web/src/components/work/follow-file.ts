/**
 * Follows the one file a junior picked for a workpaper: each save of it goes to Groundwork like
 * an upload (M3.9). No React here: the page shows what `read` answers.
 *
 * - It looks at the file's date and size every few seconds, never while the tab is hidden, and
 *   only while the work's page is open.
 * - Programs save by swapping files, so for a moment a file can be gone, locked or half there.
 *   That is tried again a few times before anything is said.
 * - A new version waits while the junior is in the middle of something (`Hold`).
 * - Each version says which one it follows on, so a change from elsewhere is never overwritten:
 *   then following ends.
 *
 * The handle is only in this tab's memory. It is never stored, and only ever read from.
 */
import type { SheetChoice } from "@groundwork/core";
import { ApiError } from "@/api";
import { MAX_BYTES } from "./file-limits";

export type FileHandle = Pick<FileSystemFileHandle, "name" | "getFile">;

/** What a new version would disturb: something that goes on without the junior's marks being
 * lost, or their own marks before the first check, which belong to the version on the page. */
export type Hold = "busy" | "marks" | undefined;

export type Trouble =
  /** A newer save is there and waits. With `marks` the junior decides. */
  | { kind: "waits" | "marks" }
  | { kind: "missing" | "unreadable" }
  | { kind: "refused" | "other"; error: ApiError }
  /** The save isn't clear, and the junior has to say something (M17.6). `answers` were given. */
  | { kind: "asks"; error: ApiError; answers: SheetChoice[] };

export type Ended =
  | "stopped"
  /** Submitted or closed. */
  | "locked"
  /** The stored work isn't the one this file was followed for. */
  | "elsewhere"
  /** The browser doesn't allow reading the file any more. */
  | "notAllowed";

export const LOOK_EVERY_MS = 3_000;
/** How many looks in a row may fail before the page says so. */
export const QUIET_LOOKS = 3;
/** Before a check: how long to wait for a file that is just being written. */
const SETTLE_MS = 300;

/** Refusals that say the work isn't as this page thinks. */
const ENDS: Record<string, Ended> = {
  changed_elsewhere: "elsewhere",
  already_submitted: "locked",
  work_item_closed: "locked",
  work_item_not_found: "stopped",
  not_signed_in: "stopped",
  password_change_required: "stopped",
  forbidden: "stopped",
};

type Page = {
  hold: () => Hold;
  /** Reads the stored work again. */
  readAgain: () => Promise<unknown>;
};
type Options = {
  handle: FileHandle;
  /** The file as it was uploaded, and what was in it. */
  taken: File;
  bytes: Uint8Array;
  /** Its version, if the answer to the upload said so. */
  updatedAt?: string | undefined;
  send: (
    file: File,
    options: { updatedAt: string; evenIfOtherReference: boolean; answers?: SheetChoice[] },
  ) => Promise<{ updatedAt: string }>;
};
type Look = {
  /** The junior pressed "Check my work", which is about their newest save. */
  mayInterrupt?: boolean;
  /** The junior answered the question the page asked. */
  isAgreed?: boolean;
  /** All answers to the questions about this save. */
  answers?: SheetChoice[];
};

export type Following = ReturnType<typeof createFollowing>;

export function createFollowing({ handle, taken, bytes, updatedAt, send }: Options) {
  let version = updatedAt;
  /** What is in the version that Groundwork has. */
  let stored = bytes;
  let takenAt = new Date().toISOString();
  /** The save that was dealt with last, and what there was to say about it. */
  let known: { modified: number; size: number; trouble?: Trouble | undefined } = {
    ...{ modified: taken.lastModified, size: taken.size },
  };
  /** What Groundwork didn't take. */
  let refused: Uint8Array | undefined;
  /** What the junior said about that one. */
  let said: SheetChoice[] = [];
  let trouble: Trouble | undefined;
  let ended: Ended | undefined;
  /** Looks in a row that found no whole file. */
  let misses = 0;
  let page: Page | undefined;
  /** The version on the page. */
  let shown: string | undefined;
  let running: Promise<void> | undefined;

  const snapshot = () => ({ name: handle.name, takenAt, trouble, ended });
  let current = snapshot();
  const listeners = new Set<() => void>();
  const tell = () => {
    current = snapshot();
    for (const listener of listeners) listener();
  };
  const say = (next: Trouble | undefined) => {
    if (next === trouble || (next && next.kind === trouble?.kind && !("error" in next))) return;
    trouble = next;
    tell();
  };
  const end = (why: Ended) => {
    if (ended) return;
    ended = why;
    trouble = undefined;
    refused = undefined;
    tell();
  };
  const missed = (kind: "missing" | "unreadable") => {
    misses++;
    if (misses > QUIET_LOOKS) say({ kind });
  };
  const compare = () => {
    version ??= shown;
    if (version && shown && shown > version) end("elsewhere");
  };

  /** One at a time, so versions can't arrive out of order. */
  async function look(how: Look = {}): Promise<void> {
    while (running) await running;
    running = attempt(how).finally(() => {
      running = undefined;
      if (!ended) compare();
    });
    return running;
  }

  async function attempt({ mayInterrupt = false, isAgreed = false, answers }: Look) {
    if (ended || !page || !version) return;
    let file: File;
    try {
      file = await handle.getFile();
    } catch (error) {
      const reason = error instanceof DOMException ? error.name : "";
      if (reason === "NotAllowedError" || reason === "SecurityError") end("notAllowed");
      else missed(reason === "NotFoundError" ? "missing" : "unreadable");
      return;
    }
    const { lastModified: modified, size } = file;
    const isKnown = modified === known.modified && size === known.size;
    /** Nothing more to do about this save. */
    const dealtWith = (about?: Trouble) => {
      known = { modified, size, trouble: about };
      misses = 0;
      say(about);
    };
    const isTold = isAgreed || answers !== undefined;
    if (isKnown && !isTold) return dealtWith(known.trouble);
    if (size > MAX_BYTES) {
      return dealtWith({ kind: "refused", error: new ApiError("file_too_large") });
    }

    let content: Uint8Array<ArrayBuffer>;
    try {
      content = new Uint8Array(await file.arrayBuffer());
    } catch {
      return missed("unreadable");
    }
    if (isSame(content, stored)) return dealtWith();
    const wasRefused = refused !== undefined && isSame(content, refused);
    if (wasRefused && !isTold) return dealtWith(known.trouble);
    // They name cells of the save they were asked about, so they say nothing about a newer one.
    said = wasRefused ? (answers ?? said) : [];
    // Afterwards the API says what is wrong with it, as for any upload.
    if (!isWhole(content) && misses < QUIET_LOOKS) {
      misses++;
      return;
    }

    const hold = page.hold();
    if (hold === "marks" && !isAgreed) return say({ kind: "marks" });
    if (hold === "busy" && !mayInterrupt) return say({ kind: "waits" });
    // Stopped while the file was read.
    if (ended) return;
    try {
      const evenIfOtherReference = isAgreed && wasRefused && known.trouble?.kind === "other";
      const copy = new File([content], file.name, { type: file.type });
      const how = {
        updatedAt: version,
        evenIfOtherReference,
        ...(said.length > 0 && { answers: said }),
      };
      ({ updatedAt: version } = await send(copy, how));
    } catch (cause) {
      const error = cause instanceof ApiError ? cause : new ApiError("internal_error");
      const why = ENDS[error.code];
      if (why) {
        end(why);
        await page?.readAgain();
        return;
      }
      misses = 0;
      // Nobody answered, so the next look sends it again.
      if (error.code === "unreachable") return say({ kind: "refused", error });
      refused = content;
      if (error.unclear) return dealtWith({ kind: "asks", error, answers: said });
      return dealtWith({ kind: error.code === "other_reference" ? "other" : "refused", error });
    }
    stored = content;
    refused = undefined;
    said = [];
    takenAt = new Date().toISOString();
    dealtWith();
    tell();
    await page?.readAgain();
  }

  return {
    read: () => current,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    /** The work's page is open. Answers how to say that it was closed. */
    watch(opened: Page) {
      page = opened;
      const lookNow = () => {
        // A look that is under way is enough.
        if (document.visibilityState === "visible" && !running) void look();
      };
      const timer = setInterval(lookNow, LOOK_EVERY_MS);
      document.addEventListener("visibilitychange", lookNow);
      window.addEventListener("focus", lookNow);
      lookNow();
      return () => {
        clearInterval(timer);
        document.removeEventListener("visibilitychange", lookNow);
        window.removeEventListener("focus", lookNow);
        if (page === opened) page = undefined;
      };
    },
    /** The page shows this version of the work now. */
    sees(updatedAt: string) {
      shown = updatedAt;
      // Until the answer is here, it can be the version that is just being sent.
      if (!running) compare();
    },
    end,
    /** The junior wants the save that the page asked about. */
    takeAnyway: () => look({ isAgreed: true }),
    /**
     * The junior's answers to the questions about the last save, all of them each time. Throws
     * the next question, or that an answer doesn't fit. Whatever else comes of it, the line says.
     */
    async answer(answers: SheetChoice[]): Promise<void> {
      const before = trouble;
      await look({ mayInterrupt: true, answers });
      if (trouble?.kind === "asks" && trouble !== before) throw trouble.error;
      if (trouble?.kind === "refused" && trouble.error.fields.includes("answers")) {
        const { error } = trouble;
        // The question stays open.
        known = { ...known, trouble: before };
        say(before);
        throw error;
      }
    },
    /**
     * Before a check or a submit, which are about the newest save. A check takes it first. A
     * submit is final, so nothing is submitted that the junior hasn't seen here. Answers the
     * version, if the file is still followed, or throws.
     */
    async settle(action: "check" | "submit"): Promise<string | undefined> {
      if (ended) return undefined;
      misses = 0;
      const how = { mayInterrupt: action === "check" };
      await look(how);
      while (misses > 0 && misses <= QUIET_LOOKS && !ended) {
        await new Promise((resolve) => setTimeout(resolve, SETTLE_MS));
        await look(how);
      }
      if (ended === "elsewhere") throw new ApiError("changed_elsewhere");
      if (ended) return undefined;
      if (trouble?.kind === "waits") throw new ApiError("newer_save_waits");
      // Without the file there is no newer save.
      if (trouble && trouble.kind !== "missing") throw new ApiError("newest_save_missing");
      return version;
    },
  };
}

const isSame = (a: Uint8Array, b: Uint8Array) =>
  a.length === b.length && a.every((byte, i) => byte === b[i]);

/** An .xlsx is a zip file, and the end of one is written last: "PK", 5, 6, and at its very end
 * the length of a comment. */
function isWhole(bytes: Uint8Array): boolean {
  const END = 22;
  const { length } = bytes;
  if (length < END || bytes[0] !== 0x50 || bytes[1] !== 0x4b) return false;
  for (let at = length - END; at >= Math.max(0, length - END - 0xffff); at--) {
    const isEnd =
      bytes[at] === 0x50 && bytes[at + 1] === 0x4b && bytes[at + 2] === 5 && bytes[at + 3] === 6;
    const comment = (bytes[at + 20] ?? 0) + (bytes[at + 21] ?? 0) * 256;
    if (isEnd && at + END + comment === length) return true;
  }
  return false;
}

/**
 * The files this tab follows, by person and work item: from the dialog that uploads one, over
 * its page, to a visit to another page and back. Gone when the tab closes or the person signs
 * out.
 */
const followed = new Map<string, Following>();
const watchers = new Set<() => void>();
const changed = () => {
  for (const watcher of watchers) watcher();
};
export const followedFiles = {
  key: (personId: string, workItemId: string) => `${personId}:${workItemId}`,
  get: (key: string) => followed.get(key),
  /** A new upload takes the place of the file that was followed, if any. */
  set(key: string, following: Following | undefined) {
    followed.get(key)?.end("stopped");
    if (following) followed.set(key, following);
    changed();
  },
  forget(key: string) {
    followed.get(key)?.end("stopped");
    if (followed.delete(key)) changed();
  },
  forgetAll() {
    for (const key of [...followed.keys()]) followedFiles.forget(key);
  },
  subscribe(watcher: () => void) {
    watchers.add(watcher);
    return () => void watchers.delete(watcher);
  },
};
