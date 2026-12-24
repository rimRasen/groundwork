/** The names of a rule's fields and values in the interface. */
import type { TFunction } from "i18next";
import { listOf } from "@/dates";
import type en from "@/locales/en.json";
import {
  type Choice,
  checkFields,
  type Field,
  type ParamName,
  type Part,
  shownAs,
} from "./rule-form";
import type { Rule } from "./rules";

type Texts = (typeof en)["playbook"];
/** i18next reads a dot in a key as a step down, so these keys have dashes. */
const dashed = <T extends string>(name: string) => name.replaceAll(".", "-") as T;

export const nameOfSetting = (t: TFunction, rule: Rule, name: string) =>
  rule.check.type === "deterministic"
    ? t(`playbook.params.${name as ParamName}`)
    : t("playbook.fields.hint", { name: name.replaceAll("_", " ") });

export const nameOfField = (t: TFunction, path: string) =>
  t(`playbook.fields.${dashed<Exclude<keyof Texts["fields"], "hint">>(path)}`);

export const nameOfChoice = (t: TFunction, choice: string) =>
  t(`playbook.choices.${choice as Choice}`);

export const nameOfPlace = (t: TFunction, { location }: Rule) =>
  t(`playbook.locations.${dashed<keyof Texts["locations"]>(location)}`);

export const namesOfParts = (t: TFunction, parts: readonly Part[]) =>
  listOf(parts.map((part) => t(`playbook.parts.${part}`)));

/** A setting's value for reading. */
export function settingText(t: TFunction, rule: Rule, field: Field): string {
  const value = shownAs(rule, field);
  if (field.kind === "flag") return t(value ? "playbook.yes" : "playbook.no");
  if (Array.isArray(value)) return listOf(value.map((one) => nameOfChoice(t, one)));
  if (field.kind === "choice") return nameOfChoice(t, value);
  if (field.kind === "lines" && value) return listOf(value.split("\n"));
  return value || t("playbook.blank");
}

export const settingsOf = (t: TFunction, rule: Rule) =>
  checkFields(rule).map((field) => ({
    path: field.path,
    name: nameOfSetting(t, rule, field.name),
    text: settingText(t, rule, field),
  }));

/** Why a field was refused. The API says which field, not why. */
export function wrongText(t: TFunction, field: Field, typed: string): string {
  const { path, kind } = field;
  const text = typed.trim();
  if (path === "title") return t("playbook.wrong.title");
  if (path === "statement" || path === "applies_when.judged") return t("playbook.wrong.long");
  if (path === "check.criterion") return t("playbook.wrong.criterion");
  if (path.startsWith("questions.")) return t("playbook.wrong.question");
  if (path === "skill") return t("playbook.wrong.skill");
  if (path === "source.section") return t("playbook.wrong.section");
  if (path.startsWith("examples.")) return t("playbook.wrong.text");
  if (kind === "number") {
    return t(path.endsWith(".min_words") ? "playbook.wrong.words" : "playbook.wrong.number");
  }
  if (kind === "choices") return t("playbook.wrong.choices");
  if (kind === "text" || kind === "line" || kind === "pattern") {
    if (path.startsWith("check.") && text.startsWith("$")) return t("playbook.wrong.dollar");
    if (kind === "pattern") return t("playbook.wrong.pattern");
    if (path.startsWith("check.") && !text) return t("playbook.wrong.text");
  }
  return t("playbook.wrong.other");
}
