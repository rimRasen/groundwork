/** The firm's playbook, as the admin's pages read it. */
import { queryOptions } from "@tanstack/react-query";
import type { InferResponseType } from "hono/client";
import { answer, api } from "@/api";

export type Playbook = InferResponseType<typeof api.playbook.$get>;
export type Skill = Playbook["skills"][number];
/** A rule as it is now, with its version. */
export type RuleNow = Playbook["rules"][number];
/** What a version says. */
export type Rule = RuleNow["rule"];
type RuleApi = (typeof api.playbook.rules)[":id"];
export type RuleWithVersions = InferResponseType<RuleApi["$get"], 200>;

/** Every query about the playbook starts with this, so a change refreshes all of them. */
export const PLAYBOOK = ["playbook"];

export const playbookQuery = queryOptions({
  queryKey: [...PLAYBOOK, "all"],
  queryFn: () => answer(api.playbook.$get()),
});

export const ruleQuery = (id: string) =>
  queryOptions({
    queryKey: [...PLAYBOOK, "rule", id],
    queryFn: () => answer(api.playbook.rules[":id"].$get({ param: { id } })),
  });

export type Health = InferResponseType<(typeof api.admin.rules.health)["$get"], 200>;

/** How each rule does. Part of the playbook, so switching a rule reads it again. */
export const healthQuery = queryOptions({
  queryKey: [...PLAYBOOK, "health"],
  queryFn: () => answer(api.admin.rules.health.$get()),
});

/** The text of one section of a standard. */
export const sectionQuery = ({ document, section }: Rule["source"]) =>
  queryOptions({
    queryKey: [...PLAYBOOK, "section", document, section],
    queryFn: () =>
      answer(api.playbook.sections[":document"][":section"].$get({ param: { document, section } })),
  });
