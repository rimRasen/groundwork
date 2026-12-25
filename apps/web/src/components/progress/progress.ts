/** The junior's own numbers, live. */
import { queryOptions } from "@tanstack/react-query";
import { answer, api } from "@/api";
import type { Estimate } from "./sentences";

export const progressQuery = queryOptions({
  queryKey: ["progress"],
  queryFn: () => answer(api.me.progress.$get()),
});

/** The rules that stayed clean after coaching. The junior's alone, like everything live. */
export const lastingQuery = queryOptions({
  queryKey: ["lasting"],
  queryFn: () => answer(api.me.lasting.$get()),
});

/** Where new work gives less help (M6.7). The junior's alone too. */
export const lessHelpQuery = queryOptions({
  queryKey: ["less-help"],
  queryFn: () => answer(api.me["less-help"].$get()),
});

/** Whether there is any month to draw. */
export const hasMonths = ({ months }: Estimate) => months.some(({ rate }) => rate !== null);

/** Whether there is a rate to show, for the 90 days or a month. */
export const hasNumbers = (estimate: Estimate) => estimate.range !== null || hasMonths(estimate);

/** Whether a skill has any evidence, also from before the 90 days. */
export const hasEvidence = ({ opportunities, months }: Estimate) =>
  opportunities > 0 || months.some((month) => month.opportunities > 0);

/** The skills by area, in the order they come in. */
export function byArea(skills: readonly Estimate[]): [string, Estimate[]][] {
  const areas = new Map<string, Estimate[]>();
  for (const one of skills) {
    areas.set(one.skill.area, [...(areas.get(one.skill.area) ?? []), one]);
  }
  return [...areas];
}
