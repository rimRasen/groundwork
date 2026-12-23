import type { Location } from "../playbook/index.js";
import type { EmailContent } from "../work/email.js";

/** What the checker knows about an email from the firm's register, not from the text. */
export type EmailContext = {
  /** The junior's full name. */
  sender: string;
  /** The client the email goes to; null for an internal email. */
  recipientClient: string | null;
  /** Whether the engagement's audit report was signed when the check ran (D-022). */
  auditReportSigned: boolean;
};

export type EmailWork = { type: "email"; content: EmailContent; context: EmailContext };
export type Work = EmailWork;

/** Where a problem is. No span or quote when something is missing: there is nothing to mark. */
export type Problem = {
  location: Location;
  /** Text offsets in the subject if that is the location, otherwise in the body. */
  span?: { start: number; end: number };
  quote?: string;
};

/** A deterministic check: the problems it finds, or none. */
export type EmailCheck = (
  work: EmailWork,
  params: Record<string, unknown>,
  location: Location,
) => Problem[];
