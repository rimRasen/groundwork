/**
 * Reads a playbook: YAML text → validated, cross-checked playbook with `$constant`
 * values resolved. Reports every problem at once, each with its path.
 */
import { parse as parseYaml } from "yaml";
import { CHECK_PARAMS } from "./params.js";
import { withPartNames } from "./part-names.js";
import { type PlaybookFile, PlaybookFileSchema, type Rule } from "./schema.js";
import { CHECK_FUNCTIONS, CONDITIONS, LOCATIONS } from "./vocabulary.js";

export type PlaybookIssue = { path: string; message: string };

export class PlaybookError extends Error {
  override readonly name = "PlaybookError";
  constructor(readonly issues: PlaybookIssue[]) {
    super(`Invalid playbook:\n${issues.map((i) => `- ${i.path}: ${i.message}`).join("\n")}`);
  }
}

export type Playbook = PlaybookFile;

export function parsePlaybookYaml(text: string): Playbook {
  let raw: unknown;
  try {
    raw = parseYaml(text);
  } catch (error) {
    throw new PlaybookError([{ path: "(file)", message: `not valid YAML: ${String(error)}` }]);
  }
  return parsePlaybook(raw);
}

export function parsePlaybook(raw: unknown): Playbook {
  const shape = PlaybookFileSchema.safeParse(raw);
  if (!shape.success) {
    throw new PlaybookError(
      shape.error.issues.map((issue) => ({
        path: issue.path.map(String).join(".") || "(root)",
        message: issue.message,
      })),
    );
  }
  const playbook = { ...shape.data, rules: shape.data.rules.map(withPartNames) };
  const issues = crossCheck(playbook);
  if (issues.length > 0) throw new PlaybookError(issues);
  const resolved = resolveConstants(playbook);
  const paramIssues = checkParams(resolved);
  if (paramIssues.length > 0) throw new PlaybookError(paramIssues);
  return resolved;
}

/** Each check function gets the params it needs. Runs once the constants are filled in. */
function checkParams(playbook: Playbook): PlaybookIssue[] {
  return playbook.rules.flatMap((rule, i) => {
    if (rule.check.type !== "deterministic") return [];
    const result = CHECK_PARAMS[rule.check.function].safeParse(rule.check.params);
    if (result.success) return [];
    return result.error.issues.map((issue) => ({
      path: [`rules.${i}(${rule.id}).check.params`, ...issue.path.map(String)].join("."),
      message: issue.message,
    }));
  });
}

/** The parts of a playbook a single rule refers to. */
export type RuleContext = Pick<Playbook, "documents" | "skills">;

/**
 * Checks one rule the way a whole playbook is checked, for editing in the app. Constants
 * are already filled in there, so a "$name" is an error. Paths start at the rule.
 */
export function parseRule(raw: unknown, context: RuleContext): Rule {
  try {
    const { rules } = parsePlaybook({
      format: "groundwork-playbook/1",
      organization: "-",
      ...context,
      rules: [raw],
    });
    return rules[0] as Rule;
  } catch (error) {
    if (!(error instanceof PlaybookError)) throw error;
    throw new PlaybookError(
      error.issues.map((issue) => ({
        ...issue,
        path: issue.path.replace(/^rules\.0(\([^)]*\))?\.?/, "") || "(root)",
      })),
    );
  }
}

function crossCheck(playbook: PlaybookFile): PlaybookIssue[] {
  const issues: PlaybookIssue[] = [];
  const skillIds = new Set<string>();
  for (const [i, skill] of playbook.skills.entries()) {
    if (skillIds.has(skill.id))
      issues.push({ path: `skills.${i}.id`, message: `duplicate skill ${skill.id}` });
    skillIds.add(skill.id);
  }

  const ruleIds = new Set<string>();
  for (const [i, rule] of playbook.rules.entries()) {
    const at = (field: string) => `rules.${i}(${rule.id}).${field}`;
    if (ruleIds.has(rule.id)) issues.push({ path: at("id"), message: "duplicate rule id" });
    ruleIds.add(rule.id);

    if (!skillIds.has(rule.skill))
      issues.push({ path: at("skill"), message: `unknown skill ${rule.skill}` });
    if (!(rule.source.document in playbook.documents)) {
      issues.push({
        path: at("source.document"),
        message: `unknown document ${rule.source.document}`,
      });
    }
    if (LOCATIONS[rule.location] !== rule.applies_to) {
      issues.push({
        path: at("location"),
        message: `${rule.location} is not a ${rule.applies_to} location`,
      });
    }
    for (const condition of rule.applies_when.when) {
      if (CONDITIONS[condition] !== rule.applies_to) {
        issues.push({
          path: at("applies_when.when"),
          message: `${condition} is not a ${rule.applies_to} condition`,
        });
      }
    }
    if (rule.applies_when.scope === "each_line" && rule.applies_to !== "workpaper") {
      issues.push({
        path: at("applies_when.scope"),
        message: "each_line only applies to workpapers",
      });
    }
    if (rule.check.type === "deterministic") {
      if (rule.applies_when.judged) {
        issues.push({
          path: at("applies_when.judged"),
          message: "only AI-judged rules can have a judged condition",
        });
      }
      if (CHECK_FUNCTIONS[rule.check.function] !== rule.applies_to) {
        issues.push({
          path: at("check.function"),
          message: `${rule.check.function} doesn't check ${rule.applies_to}s`,
        });
      }
    }
    for (const name of constantRefs(rule)) {
      if (!(name in playbook.constants))
        issues.push({ path: at("check"), message: `unknown constant $${name}` });
    }
  }
  return issues;
}

function constantRefs(rule: Rule): string[] {
  const values = rule.check.type === "deterministic" ? rule.check.params : rule.check.hints;
  return Object.values(values)
    .filter((value): value is string => typeof value === "string" && value.startsWith("$"))
    .map((value) => value.slice(1));
}

function resolveConstants(playbook: PlaybookFile): Playbook {
  const resolve = (values: Record<string, unknown>) =>
    Object.fromEntries(
      Object.entries(values).map(([key, value]) => [
        key,
        typeof value === "string" && value.startsWith("$")
          ? playbook.constants[value.slice(1)]
          : value,
      ]),
    );
  return {
    ...playbook,
    rules: playbook.rules.map((rule) =>
      rule.check.type === "deterministic"
        ? { ...rule, check: { ...rule.check, params: resolve(rule.check.params) } }
        : { ...rule, check: { ...rule.check, hints: resolve(rule.check.hints) } },
    ),
  };
}
