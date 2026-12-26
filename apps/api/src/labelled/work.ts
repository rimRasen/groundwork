/** Labelled items as the checker sees them: the work plus what the firm's register knows. */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { type EmailWork, parsePlaybookYaml, type Rule, type WorkpaperWork } from "@groundwork/core";
import { parseRegister } from "../firm/register.js";
import { readWorkpaper } from "../work/excel.js";
import {
  type LabelledEmail,
  type LabelledWorkpaper,
  labelledDir,
  loadLabelledEmails,
  loadLabelledWorkpapers,
} from "./format.js";

const firmFile = (name: string) =>
  readFileSync(new URL(`../../../../data/firm/${name}`, import.meta.url), "utf8");
export const playbook = parsePlaybookYaml(firmFile("playbook.yaml"));
export const register = parseRegister(firmFile("register.yaml"));

/**
 * Rules that no labelled item mentions, so nobody knows how often the checker is right about
 * them. labelled-set.test.ts names them, so that a rule can't end up here unnoticed.
 */
export function unlabelledRules(rules: Rule[]): Rule[] {
  const known = new Set(
    [...loadLabelledEmails(), ...loadLabelledWorkpapers()].flatMap(
      ({ labels }) => labels.opportunities,
    ),
  );
  return rules.filter(({ id }) => !known.has(id));
}

export function emailWork(email: LabelledEmail): EmailWork {
  const { from, to, subject, body, attachments } = email;
  const engagement = register.engagements.find((e) => e.code === email.engagement);
  const client = to.type === "client" && register.clients.find((c) => c.code === to.client);
  return {
    type: "email",
    content: { to, subject, body, attachments },
    context: {
      sender: register.staff[from] ?? "",
      recipientClient: client ? client.name : null,
      auditReportSigned: engagement?.audit_report_signed_on !== undefined,
    },
  };
}

/** Read from the .xlsx file, not from the spec beside it. */
export async function workpaperWork(item: LabelledWorkpaper): Promise<WorkpaperWork> {
  const engagement = register.engagements.find((e) => e.code === item.engagement);
  return {
    type: "workpaper",
    content: await readWorkpaper(readFileSync(join(labelledDir, "workpapers", item.file))),
    context: {
      engagementIndex: Object.keys(engagement?.workpapers ?? {}),
      staffInitials: Object.keys(register.staff),
    },
  };
}
