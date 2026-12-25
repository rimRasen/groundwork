/**
 * Saves an email while it is written, without ever losing text. No React here: the composer
 * shows what `read` answers.
 *
 * - One request at a time, and the newest text after it, so answers can't arrive out of order.
 * - Each save says which version it is based on, and the API refuses it if there is a newer
 *   one. Then it reads the stored email. If that isn't a text from here, someone changed it in
 *   another tab: nothing is saved until the junior chose a version.
 * - Text that isn't saved yet is also kept in this tab (sessionStorage), so it survives a
 *   reload and signing in again.
 */
import { ApiError } from "@/api";
import { type EmailContent, type ItemState, isLocked } from "./work-items";

export type Draft = { content: EmailContent; aiAssisted: boolean };
/** `updatedAt` is the version, as the API gives it. */
type Stored = { draft: Draft; state: ItemState; updatedAt: string };

export type SaveStatus =
  | "saved"
  /** Changed, and saved in a moment. */
  | "waiting"
  | "saving"
  /** No answer, or an error on the other side. Tried again by itself. */
  | "failed"
  /** The API doesn't accept this text; `error` names the fields. */
  | "refused"
  | "signed_out"
  /** `other` was saved somewhere else. */
  | "conflict"
  /** Submitted or closed: it can't be changed any more. */
  | "locked"
  /** Deleted, or not this person's: someone else signed in. */
  | "gone";

export const SAVE_AFTER_MS = 1_500;
const FIRST_RETRY_MS = 2_000;
const LONGEST_RETRY_MS = 30_000;
/** Refusals that say the stored email isn't the one this tab knows. */
const NOT_THE_NEWEST = ["changed_elsewhere", "already_submitted", "work_item_closed"];

type TabStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;
/** Only asking for `sessionStorage` already fails when a browser blocks it. */
const thisTab: TabStorage = {
  getItem: (key) => sessionStorage.getItem(key),
  setItem: (key, value) => sessionStorage.setItem(key, value),
  removeItem: (key) => sessionStorage.removeItem(key),
};

type Options = {
  opened: Stored;
  load: () => Promise<Stored>;
  /** Refused with `changed_elsewhere` if `updatedAt` isn't the stored version. */
  save: (draft: Draft, updatedAt: string) => Promise<{ updatedAt: string }>;
  /** Names the copy in this tab: one per person and work item. */
  copyKey: string;
  storage?: TabStorage;
};

/** PostgreSQL gives the fields back in another order. */
const flat = ({ content: { to, subject, body, attachments } }: Draft) =>
  JSON.stringify([to.type === "client" ? to.client : null, to.name, subject, body, attachments]);
const sameContent = (a: Draft, b: Draft) => flat(a) === flat(b);
const same = (a: Draft, b: Draft) => sameContent(a, b) && a.aiAssisted === b.aiAssisted;

export type Autosave = ReturnType<typeof createAutosave>;

export function createAutosave({ opened, load, save, copyKey, storage = thisTab }: Options) {
  let draft = opened.draft;
  let state = opened.state;
  let version = opened.updatedAt;
  /** The text the API holds, as far as we know. */
  let saved = opened.draft;
  /** Texts that were sent without an answer whether they arrived. They may turn up later. */
  let sent: Draft[] = [];
  let status: SaveStatus = "saved";
  let error: ApiError | undefined;
  let other: Draft | undefined;
  /** The text came from the copy in this tab. */
  let restored = false;
  /** The text was replaced by a newer one from elsewhere. */
  let updated = false;
  let kept = false;
  /** The junior chose to leave without saving. */
  let givenUp = false;
  let failures = 0;
  /** How often someone else's text replaced the one here. */
  let replaced = 0;
  /** Why the last request failed. Also set when there was nothing to lose. */
  let missed: ApiError | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let running: Promise<void> | undefined;

  const isSaved = () => same(draft, saved);
  const without = (text: Draft) => sent.filter((one) => !same(one, text));

  const copy = readCopy(storage, copyKey);
  if (copy && !same(copy.draft, opened.draft)) {
    draft = copy.draft;
    kept = true;
    sent = copy.sent;
    if (isLocked(state)) status = "locked";
    else if ([copy.saved, ...sent].some((text) => same(text, saved))) {
      status = "waiting";
      restored = true;
    } else {
      status = "conflict";
      other = opened.draft;
    }
  } else if (isLocked(state)) status = "locked";

  const snapshot = () => ({
    draft,
    /** The text the API holds, as far as we know. */
    saved,
    /** Its version. */
    updatedAt: version,
    state,
    status,
    /** What went wrong last. It stays until a save works, so also while it tries again. */
    error,
    other,
    restored,
    updated,
    /** The unsaved text is safe in this tab. */
    kept,
  });
  let current = snapshot();
  const listeners = new Set<() => void>();
  const tell = () => {
    current = snapshot();
    for (const listener of listeners) listener();
  };

  const keepCopy = () => {
    try {
      if (isSaved() || givenUp) storage.removeItem(copyKey);
      else storage.setItem(copyKey, JSON.stringify({ draft, saved, sent }));
      kept = !isSaved() && !givenUp;
    } catch {
      kept = false;
    }
  };
  const saveIn = (ms: number) => {
    clearTimeout(timer);
    timer = setTimeout(() => void run(), ms);
  };
  /** Nothing more happens by itself until the junior decides. */
  const isStopped = () => status === "conflict" || status === "locked" || status === "gone";

  function run(): Promise<void> {
    running ??= attempt().finally(() => {
      running = undefined;
    });
    return running;
  }

  async function attempt() {
    clearTimeout(timer);
    timer = undefined;
    if (!isSaved()) {
      status = "saving";
      tell();
    }
    let sending: Draft | undefined;
    try {
      let mayContinue = !isSaved() || take(await load());
      // A second time when the newer version turned out to be from here.
      for (let i = 0; i < 2 && mayContinue && !isSaved() && !givenUp; i++) {
        const before = sent;
        sending = draft;
        sent = [...sent, sending];
        keepCopy();
        if (await arrives(sending)) {
          if (!sameContent(sending, saved)) state = "draft";
          saved = sending;
          sent = without(saved);
          break;
        }
        sent = before;
        sending = undefined;
        mayContinue = take(await load());
      }
      if (mayContinue) status = isSaved() || givenUp ? "saved" : "waiting";
      error = undefined;
      missed = undefined;
      failures = 0;
    } catch (cause) {
      failed(cause instanceof ApiError ? cause : new ApiError("internal_error"), sending);
    }
    keepCopy();
    if (status === "waiting") saveIn(SAVE_AFTER_MS);
    tell();
  }

  /** False when the API holds something else than this tab thinks, so it saved nothing. */
  async function arrives(sending: Draft): Promise<boolean> {
    try {
      ({ updatedAt: version } = await save(sending, version));
      return true;
    } catch (cause) {
      if (cause instanceof ApiError && NOT_THE_NEWEST.includes(cause.code)) return false;
      throw cause;
    }
  }

  /** Compares the stored email with this tab. False when it stops here: the email is locked,
   * or the junior has to choose. */
  function take(stored: Stored): boolean {
    ({ state, updatedAt: version } = stored);
    const wasSaved = isSaved();
    const isOurs = [saved, ...sent].some((text) => same(text, stored.draft));
    if (isLocked(state)) {
      saved = stored.draft;
      if (wasSaved || isSaved()) draft = saved;
      status = "locked";
      return false;
    }
    if (!isOurs && !wasSaved && !same(draft, stored.draft)) {
      other = stored.draft;
      status = "conflict";
      return false;
    }
    saved = stored.draft;
    if (!isOurs && wasSaved) {
      draft = saved;
      updated = true;
      replaced++;
    }
    sent = without(saved);
    return true;
  }

  function failed(cause: ApiError, sending: Draft | undefined) {
    missed = cause;
    const noAnswer = cause.code === "unreachable" || cause.code === "internal_error";
    if (sending && !noAnswer) sent = without(sending);
    // It was only a look, and there is nothing to lose. The next change finds out.
    if (isSaved() && !sending) {
      status = "saved";
      return;
    }
    error = cause;
    if (cause.code === "not_signed_in") status = "signed_out";
    else if (cause.code === "invalid_input") {
      // Fixed while it was being refused: try the newer text.
      status = sending && !same(sending, draft) ? "waiting" : "refused";
    } else if (cause.code === "work_item_not_found" || cause.code === "forbidden") status = "gone";
    else {
      status = "failed";
      saveIn(Math.min(FIRST_RETRY_MS * 2 ** failures, LONGEST_RETRY_MS));
      failures++;
    }
  }

  /** Answers whether everything is saved. */
  async function saveNow(): Promise<boolean> {
    while (true) {
      if (running) await running;
      if (isSaved()) return true;
      if (isStopped() || givenUp) return false;
      await run();
      if (status !== "saved" && status !== "waiting") return false;
    }
  }

  return {
    read: () => current,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    /** Starts saving what an earlier visit left unsaved. */
    start() {
      if (status === "waiting") saveIn(SAVE_AFTER_MS);
    },
    stop: () => clearTimeout(timer),

    change(next: Draft) {
      if (status === "locked" || status === "gone") return;
      draft = next;
      givenUp = false;
      keepCopy();
      if (status === "saved" || status === "refused") {
        status = "waiting";
        error = undefined;
        // A request that is under way goes on with this text by itself.
        if (!running) saveIn(SAVE_AFTER_MS);
      } else if (status === "failed" && !running && timer === undefined) saveIn(SAVE_AFTER_MS);
      tell();
    },
    /** Tries now: the junior asked, came back to this tab, or the network is back. */
    look() {
      if (!isStopped() && !givenUp) void run();
    },
    saveNow,
    /**
     * Before a check or a submit, which use the stored text: saves, then makes sure that the
     * stored text is the one shown here. Answers that text, or throws.
     */
    async settle(): Promise<Draft> {
      if (!(await saveNow())) throw new ApiError("not_saved");
      if (isLocked(state)) return saved;
      const before = replaced;
      await run();
      if (missed) throw missed;
      if (replaced !== before || isStopped()) throw new ApiError("changed_elsewhere");
      return saved;
    },
    /** Nothing here would be lost if the page closed now. */
    isSafe: () => isSaved() || givenUp,

    /** Leaves the unsaved text behind. The page is about to close. */
    leave() {
      clearTimeout(timer);
      timer = undefined;
      givenUp = true;
      keepCopy();
      tell();
    },
    /** Goes back to the saved text. */
    discard() {
      draft = saved;
      keepCopy();
      tell();
    },
    keepMine() {
      if (!other) return;
      saved = other;
      other = undefined;
      status = "waiting";
      keepCopy();
      void run();
    },
    takeOther() {
      if (!other) return;
      saved = other;
      draft = other;
      other = undefined;
      status = "saved";
      keepCopy();
      tell();
    },
  };
}

type Copy = { draft: Draft; saved: Draft; sent: Draft[] };

function readCopy(storage: TabStorage, key: string) {
  try {
    const copy = JSON.parse(storage.getItem(key) ?? "null") as Copy;
    // Throws for anything that doesn't have the fields of an email.
    for (const text of [copy.draft, copy.saved, ...copy.sent]) {
      const { to, subject, body, attachments } = text.content;
      if ([to.name, subject, body, ...attachments].some((part) => typeof part !== "string")) return;
    }
    return copy;
  } catch {
    return;
  }
}
