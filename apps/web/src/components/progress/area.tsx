/** The skills of one area, for the junior's live page and for a finished month. */
import { useId } from "react";
import { useTranslation } from "react-i18next";
import { byArea, hasMonths, hasNumbers } from "./progress";
import type { Estimate } from "./sentences";
import { SkillCard } from "./skill-card";

type Props = {
  name: string;
  skills: readonly Estimate[];
  /** See `SkillCard`. */
  recorded?: readonly string[];
};

/** Skills with numbers first: beside their tall cards, the short ones would leave holes. */
export function Area({ name, skills, recorded }: Props) {
  const { t } = useTranslation();
  const id = useId();
  return (
    <section aria-labelledby={id} className="grid gap-3">
      <h2 id={id} className="text-lg font-semibold">
        {name}
      </h2>
      {/* Said once for all charts below it. */}
      {skills.some(hasMonths) && (
        <p className="text-xs text-muted-foreground">{t("progress.chart.caption")}</p>
      )}
      {[skills.filter(hasNumbers), skills.filter((one) => !hasNumbers(one))]
        .filter((some) => some.length > 0)
        .map((some) => (
          <div
            key={some[0]?.skill.id}
            className="grid items-start gap-4 md:grid-cols-2 lg:grid-cols-3"
          >
            {some.map((estimate) => (
              <SkillCard key={estimate.skill.id} estimate={estimate} recorded={recorded} />
            ))}
          </div>
        ))}
    </section>
  );
}

/** Said once, instead of an empty card for every skill. */
export function SkillNames({ title, skills }: { title: string; skills: readonly Estimate[] }) {
  if (skills.length === 0) return null;
  return (
    <>
      <p>{title}</p>
      <dl className="grid gap-3 sm:grid-cols-3">
        {byArea(skills).map(([area, some]) => (
          <div key={area}>
            <dt className="font-medium">{area}</dt>
            {some.map(({ skill }) => (
              <dd key={skill.id} className="text-muted-foreground">
                {skill.name}
              </dd>
            ))}
          </div>
        ))}
      </dl>
    </>
  );
}
