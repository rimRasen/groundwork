import type { Location } from "../playbook/index.js";
import type { EmailContent } from "../work/email.js";
import type { SheetSettings } from "../work/sheet/settings.js";
import type { WorkpaperContent } from "../work/workpaper.js";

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

export type WorkpaperContext = {
  /** The engagement's workpaper references, such as "C-2". Empty if the firm has no index. */
  engagementIndex: string[];
  /** The initials of everyone at the firm. */
  staffInitials: string[];
  /** What the firm's sheets always have to have, and its tick marks (M17.5). Left out: ours. */
  firm?: Pick<SheetSettings, "required" | "marks">;
};
export type WorkpaperWork = {
  type: "workpaper";
  content: WorkpaperContent;
  context: WorkpaperContext;
};
export type Work = EmailWork | WorkpaperWork;

/** Where a problem is. No span or quote when something is missing: there is nothing to mark. */
export type Problem = {
  location: Location;
  /** Emails: text offsets, in the subject if that is the location, otherwise in the body.
   * Workpapers: cells of the sheet, such as "B10". */
  span?: { start: number; end: number } | { cells: string[] };
  quote?: string;
};

/** A deterministic check: the problems it finds, or none. */
type Check<W extends Work> = (
  work: W,
  params: Record<string, unknown>,
  location: Location,
) => Problem[];
export type EmailCheck = Check<EmailWork>;
export type WorkpaperCheck = Check<WorkpaperWork>;
