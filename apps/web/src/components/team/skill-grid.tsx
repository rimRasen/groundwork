/**
 * The team's month: a row per skill, a column per junior (M7.2). Nothing is added up for a
 * person and nothing sorts it: the juniors keep the order of the API, by name.
 */
import { Link } from "@tanstack/react-router";
import { type CSSProperties, useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { SelectField } from "@/components/select-field";
import { monthAndYear } from "@/dates";
import { cn } from "@/lib/utils";
import type { TeamOverview } from "../manager-view/queries";
import { byArea } from "../progress/progress";
import { SkillCell } from "./skill-cell";

/** Stays in view while a wide team is scrolled sideways. */
const FIRST = "sticky left-0 z-10 bg-background pr-3 text-left align-top";

/** Every skill that any junior has, as they come. A junior who started later has none. */
export const skillsOf = (juniors: TeamOverview["juniors"]) => [
  ...new Map(juniors.flatMap(({ skills }) => skills).map((one) => [one.skill.id, one])).values(),
];

type Props = {
  team: TeamOverview;
  /** The month in the address, for the links. */
  chosen: string | undefined;
};

export function SkillGrid({ team: { month, juniors }, chosen }: Props) {
  const { t } = useTranslation();
  const id = useId();
  const [picked, setPicked] = useState("");
  // A small screen has room for one junior at a time.
  const onSmall = juniors.some((one) => one.id === picked) ? picked : juniors[0]?.id;
  const column = (juniorId: string) => cn(juniorId !== onSmall && "max-md:hidden");
  return (
    <section
      aria-labelledby={id}
      // biome-ignore lint/a11y/noNoninteractiveTabindex: a wide team scrolls sideways, also by keyboard
      tabIndex={0}
      // `relative` keeps the text for screen readers from making the page itself wider.
      className="relative grid grid-cols-1 gap-3 overflow-x-auto rounded-sm outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
    >
      {juniors.length > 1 && (
        <div className="md:hidden">
          <SelectField
            label={t("team.grid.junior")}
            name="junior"
            value={onSmall}
            onChange={(event) => setPicked(event.target.value)}
            options={juniors.map((one) => ({ value: one.id, text: one.name }))}
          />
        </div>
      )}
      <table
        aria-labelledby={id}
        // Fixed, so that an unfolded explanation doesn't make its column wider.
        className="w-full table-fixed text-sm md:min-w-(--all-juniors)"
        style={{ "--all-juniors": `${10 + 12 * juniors.length}rem` } as CSSProperties}
      >
        <caption id={id} className="sr-only">
          {t("team.grid.title", { month: monthAndYear(month) })}
        </caption>
        <thead>
          <tr>
            <th scope="col" className={cn(FIRST, "w-32 py-2 font-medium md:w-40")}>
              {t("team.grid.skill")}
            </th>
            {juniors.map(({ id, name }) => (
              <th key={id} scope="col" className={cn("p-1 text-left align-top", column(id))}>
                <Link
                  to="/team/$id"
                  params={{ id }}
                  search={{ month: chosen }}
                  className="inline-block py-1 font-medium underline underline-offset-4"
                >
                  {name}
                </Link>
              </th>
            ))}
          </tr>
        </thead>
        {byArea(skillsOf(juniors)).map(([area, skills], index) => (
          <tbody key={area}>
            <tr className="border-t">
              <th scope="rowgroup" className={cn(FIRST, "pt-4 pb-1 font-semibold")}>
                {area}
              </th>
              {juniors.map(({ id, name }) => (
                // The names again, because the first row is out of sight by now.
                <td key={id} className={cn("px-1 pt-4 pb-1 text-muted-foreground", column(id))}>
                  {index > 0 && name}
                </td>
              ))}
            </tr>
            {skills.map(({ skill }) => (
              <tr key={skill.id}>
                <th scope="row" className={cn(FIRST, "py-3 font-normal")}>
                  {skill.name}
                </th>
                {juniors.map(({ id, name, skills: theirs }) => (
                  <td key={id} className={cn("p-1 align-top", column(id))}>
                    <SkillCell
                      estimate={theirs.find((one) => one.skill.id === skill.id)}
                      skill={skill.name}
                      name={name}
                    />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        ))}
      </table>
    </section>
  );
}
