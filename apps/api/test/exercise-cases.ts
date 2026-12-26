/**
 * Every AI draft of data/exercises as the checker sees it (M15.1): as the junior gets it, and
 * without its planted problems. For exercises.test.ts and `record:exercises`.
 */
import { type Rule, ruleApplies, type Work } from "@groundwork/core";
import { type ExerciseFile, readExerciseFiles } from "../src/exercises/file.js";
import { applyPlants, cleanWork, type ExerciseWork, type Plant } from "../src/exercises/plant.js";
import { playbook, register } from "../src/labelled/work.js";

/** `judgedRules`: those a model is asked about. The checker asks about no rule that is off. */
export type ExerciseCase = { name: string; work: Work; plants: Plant[]; judgedRules: Rule[] };

/** Adds what the firm's register knows, as the checker does for real work. */
function withContext(file: ExerciseFile, work: ExerciseWork): Work {
  const engagement = register.engagements.find((e) => e.code === file.engagement);
  if (!engagement) throw new Error(`${file.id}: no engagement ${file.engagement}`);
  if (work.type === "workpaper") {
    return {
      ...work,
      context: {
        engagementIndex: Object.keys(engagement.workpapers),
        staffInitials: Object.keys(register.staff),
      },
    };
  }
  const { to } = work.content;
  const client = to.type === "client" && register.clients.find((c) => c.code === to.client);
  const sender = file.type === "email" && register.staff[file.from];
  if (!client || !sender) throw new Error(`${file.id}: unknown client or sender`);
  return {
    ...work,
    context: {
      sender,
      recipientClient: client.name,
      auditReportSigned: engagement.audit_report_signed_on !== undefined,
    },
  };
}

export const exerciseFiles = readExerciseFiles();

export const exerciseCases: ExerciseCase[] = exerciseFiles.flatMap((file) => {
  const asCase = (name: string, planted: { work: ExerciseWork; plants: Plant[] }) => {
    const work = withContext(file, planted.work);
    const judgedRules = playbook.rules.filter(
      (rule) => rule.enabled && rule.check.type === "ai_judged" && ruleApplies(rule, work),
    );
    return { name, work, plants: planted.plants, judgedRules };
  };
  const shown = asCase(file.id, applyPlants(file));
  return file.plants.length === 0
    ? [shown]
    : [shown, asCase(`${file.id} without its problems`, { work: cleanWork(file), plants: [] })];
});
