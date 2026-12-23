import type { Location } from "../playbook/index.js";
import type { EmailContent } from "../work/email.js";

/** An email plus what the checker knows about it from the firm's register. */
export type EmailWork = { type: "email"; content: EmailContent };
export type Work = EmailWork;

/** Where a problem is. No span or quote when something is missing: there is nothing to mark. */
export type Problem = {
  location: Location;
  /** Text offsets in the subject or body. */
  span?: { start: number; end: number };
  quote?: string;
};

/** A deterministic check: the problems it finds, or none. */
export type EmailCheck = (
  work: EmailWork,
  params: Record<string, unknown>,
  location: Location,
) => Problem[];
