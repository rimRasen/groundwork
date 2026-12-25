/**
 * A readiness report (M7.6, D-016). The junior and their managers both read this, on screen
 * and on paper. It isn't told who is looking, so it can't show them something different; what
 * only one of them can do is outside of it. The API's facts in sentences come with M7.5: until
 * then there is nothing in their place.
 */
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Note } from "@/components/note";
import { Badge } from "@/components/ui/badge";
import { fullDate, monthAndYear } from "@/dates";
import { SkillNames } from "../progress/area";
import { hasEvidence } from "../progress/progress";
import { isWithoutPeriods, sayNumbers, trendSentence } from "../progress/sentences";
import { Questions } from "../questions/questions";
import type { Report, Section, Statement } from "./queries";
import { monthsText, sayChange } from "./words";

type Props = {
  report: Report;
  /** Both of them belong to it. */
  firm: string;
};

export function ReportView({ report, firm }: Props) {
  const { t } = useTranslation();
  const { junior, notes, skills, strengths, needsSupport } = report;
  const { name } = junior;
  const period = monthsText(t, report);
  const part = (section: Section, children: ReactNode) => (
    <Note title={t(`reports.sections.${section}`)}>
      {children}
      <Comment report={report} section={section} />
    </Note>
  );
  // On paper everything that can go over the end of a sheet is a block: browsers lay the parts
  // of a grid over each other there.
  return (
    <article
      aria-label={t("reports.of", { name, period })}
      className="grid max-w-3xl grid-cols-1 gap-6 rounded-xl border p-4 sm:p-6 print:block print:max-w-none print:space-y-6 print:border-0 print:p-0"
    >
      <Head report={report} firm={firm} period={period} />
      <Note title={t("reports.notes.title")}>
        <ul className="grid list-disc gap-1 pl-5 print:block print:space-y-1">
          {notes.map((note) => (
            <li key={note}>{t(`reports.notes.${note}`, { name })}</li>
          ))}
        </ul>
      </Note>
      {part(
        "skills",
        skills.some(hasEvidence) ? (
          <>
            <p>{t("reports.skills.about")}</p>
            <ul className="grid divide-y border-y print:block">
              {skills.map((one) => (
                <Skill key={one.skill.id} {...one}>
                  <Trend trend={one.trend} rate={one.rate} month={report.to} />
                </Skill>
              ))}
            </ul>
          </>
        ) : (
          <>
            <p>{t("reports.skills.none", { name })}</p>
            <SkillNames title={t("reports.skills.names")} skills={skills} />
          </>
        ),
      )}
      {part("strengths", <Named section="strengths" statements={strengths} report={report} />)}
      {part(
        "needs_support",
        <Named section="needs_support" statements={needsSupport} report={report} />,
      )}
      <Questions questions={report.questions} name={name} isFinal={report.state === "final"} />
      <Note title={t("reports.how.title")}>
        <p>{t("reports.how.scored")}</p>
        <p>{t("progress.how.range")}</p>
      </Note>
      <Note title={t("managerView.limits.title")}>
        <p>{t("managerView.limits.why")}</p>
        <p>{t("managerView.limits.compare")}</p>
        <p>{t("managerView.limits.scope")}</p>
      </Note>
    </article>
  );
}

function Head({ report, firm, period }: Props & { period: string }) {
  const { t } = useTranslation();
  const { junior, manager, state, createdAt, sharedAt, finalizedAt } = report;
  const { name } = junior;
  // The moment of the step it is in. A commented report is still one that was shared.
  const since = state === "final" ? finalizedAt : sharedAt;
  const made = { date: fullDate(createdAt), firm };
  return (
    <div className="grid gap-2 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xl font-semibold">{t("reports.of", { name, period })}</h2>
        <Badge variant="outline" className="border-foreground text-sm">
          {t(`reports.state.${state}`)}
        </Badge>
      </div>
      <p className="text-muted-foreground">
        {manager
          ? t("reports.madeBy", { ...made, manager: manager.name })
          : t("reports.madeByNobody", made)}
      </p>
      <p>{t(`reports.status.${state}`, { name, date: since ? fullDate(since) : "" })}</p>
      {state !== "final" && <p>{t("reports.status.live", { name })}</p>}
    </div>
  );
}

type Numbers = Pick<Statement, "opportunities" | "problems" | "range" | "label">;
type SkillProps = Numbers & {
  skill: Statement["skill"];
  hardForMany: boolean;
  /** Where one label isn't enough: the numbers of each period, with its months (D-033). */
  periods?: ({ title: string } & Numbers)[] | undefined;
  children: ReactNode;
};

/** A skill with its evidence. What many juniors find hard is said wherever the skill is. */
function Skill({ skill, hardForMany, periods, children, ...whole }: SkillProps) {
  const { t } = useTranslation();
  const name = <h3 className="font-semibold">{skill.name}</h3>;
  return (
    <li className="grid gap-1 py-3 break-inside-avoid">
      {periods ? (
        <>
          {name}
          {periods.map(({ title, ...numbers }) => (
            <Evidence key={title} title={<p>{title}</p>} {...numbers} />
          ))}
        </>
      ) : (
        <Evidence title={name} {...whole} />
      )}
      {children}
      {hardForMany && <p>{t("reports.hardForMany")}</p>}
    </li>
  );
}

/** One label with the numbers it stands for. */
function Evidence({ title, ...numbers }: { title: ReactNode } & Numbers) {
  const { t } = useTranslation();
  const { opportunities, label } = numbers;
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        {title}
        {opportunities > 0 && <Badge variant="outline">{t(`progress.label.${label}`)}</Badge>}
      </div>
      <p>{sayNumbers(t, numbers)}</p>
    </>
  );
}

function Trend({
  trend,
  rate,
  month,
}: Pick<Report["skills"][number], "trend" | "rate"> & { month: string }) {
  const { t } = useTranslation();
  // Without a rate, a trend that can't be known goes without saying.
  if (rate === null && trend.label === "not_enough_evidence") return null;
  const isNamed = trend.label === "improving" || trend.label === "slipping";
  return (
    <dl className="flex flex-wrap gap-x-2">
      <dt className="text-muted-foreground">
        {t("reports.skills.trend", { month: monthAndYear(month) })}
      </dt>
      <dd>
        {isNamed && !isWithoutPeriods(trend)
          ? trendSentence(t, trend)
          : t(`progress.trendLabel.${trend.label}`)}
      </dd>
    </dl>
  );
}

type NamedProps = {
  section: Exclude<Section, "skills">;
  statements: Statement[];
  report: Report;
};

/**
 * Where a change is the reason, the later months decided, so they come first and the whole
 * period after them. Each says which months it is about, because their labels can differ.
 */
function Named({ section, statements, report }: NamedProps) {
  const { t } = useTranslation();
  const periodsOf = ({ change, reason, ...whole }: Statement) => {
    if (reason !== "change") return undefined;
    const later = change?.now;
    return [
      ...(later
        ? [{ title: t("reports.laterMonths", { period: monthsText(t, later) }), ...later }]
        : []),
      { title: t("reports.wholePeriod", { period: monthsText(t, report) }), ...whole },
    ];
  };
  if (statements.length === 0) return <p>{t(`reports.${section}.none`)}</p>;
  return (
    <>
      <p>{t(`reports.${section}.about`)}</p>
      <ul className="grid divide-y border-y print:block">
        {statements.map((statement) => {
          const { reason, change, ...evidence } = statement;
          return (
            <Skill key={evidence.skill.id} {...evidence} periods={periodsOf(statement)}>
              <p>{t(`reports.why.${section}.${reason}`)}</p>
              {change && <p>{sayChange(t, { reason, change })}</p>}
            </Skill>
          );
        })}
      </ul>
    </>
  );
}

function Comment({ report, section }: { report: Report; section: Section }) {
  const { t } = useTranslation();
  const comment = report.comments.find((one) => one.section === section);
  if (!comment) return null;
  return (
    <figure className="mt-2 grid gap-1 border-l-4 border-foreground pl-3">
      <figcaption className="font-medium">
        {t("reports.comment", { name: report.junior.name })}
      </figcaption>
      <blockquote className="wrap-anywhere whitespace-pre-wrap">{comment.text}</blockquote>
    </figure>
  );
}
