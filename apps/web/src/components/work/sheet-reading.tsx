/**
 * "How Groundwork read your sheet" (M17.6), for the junior alone. Open before the first check,
 * because whatever was read wrongly is checked wrongly. For our template one line is enough:
 * there every part has its own cell.
 */
import type { TFunction } from "i18next";
import { type ReactNode, useId } from "react";
import { useTranslation } from "react-i18next";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { amount, listOf, utcDate } from "@/dates";
import { cn } from "@/lib/utils";
import type { OtherSheet } from "./any-rows";
import { howRead, type ReadColumn, type ReadPart } from "./how-read";
import { capital, isOurs, partName } from "./sheet-question";
import { isLocked, type WorkpaperContent, type WorkpaperItem } from "./work-items";

type Props = { item: WorkpaperItem; content: WorkpaperContent; isOpen: boolean };

export function SheetReading({ item, content, isOpen }: Props) {
  const { t } = useTranslation();
  const id = useId();
  const { layout } = content;
  if (!layout) {
    if (!isOpen) return null;
    return <p className="text-sm text-muted-foreground">{t("sheet.read.template")}</p>;
  }
  const { missing = [], notApplying = [] } = item;
  const { cells: unused, more } = layout.unused ?? { cells: [], more: 0 };
  return (
    <section aria-labelledby={id} className="min-w-0 rounded-md border px-3 py-2 text-sm">
      <details open={isOpen}>
        <summary className="cursor-pointer">
          <h2 id={id} className="inline font-semibold">
            {t("sheet.read.title")}
          </h2>
        </summary>
        <div className="mt-3 grid min-w-0 gap-4">
          <p className="max-w-3xl">{t("sheet.read.about")}</p>
          <Columns sheet={{ ...content, layout }} />
          <Parts sheet={{ ...content, layout }} />
          {missing.length > 0 && (
            <Part title={t("sheet.read.missing")}>
              <ul className="list-disc pl-5">
                {missing.map(({ name, word, required }) => (
                  <li key={name}>
                    {capital(partName(t, name, word))} {t("sheet.read.word", { word })}
                    {": "}
                    {t(required ? "sheet.read.required" : "sheet.read.optional")}
                  </li>
                ))}
              </ul>
            </Part>
          )}
          {unused.length > 0 && (
            <Part title={t("sheet.read.unused")} about={t("sheet.read.unusedAbout")}>
              <Unused cells={unused} more={more} />
            </Part>
          )}
          {notApplying.length > 0 && (
            <Part title={t("sheet.read.rules")} about={t("sheet.read.rulesAbout")}>
              <ul className="list-disc pl-5">
                {notApplying.map((rule) => (
                  <li key={rule.id}>{rule.title}</li>
                ))}
              </ul>
            </Part>
          )}
          {!isLocked(item.state) && (
            <Part title={t("sheet.read.wrong")}>
              <p className="max-w-3xl">
                {t(layout.answers?.length ? "sheet.read.wrongAnswer" : "sheet.read.wrongWord")}
              </p>
            </Part>
          )}
        </div>
      </details>
    </section>
  );
}

function Part({ title, about, children }: { title: string; about?: string; children: ReactNode }) {
  return (
    <div className="grid min-w-0 gap-1">
      <h3 className="font-medium">{title}</h3>
      {about && <p className="max-w-3xl text-muted-foreground">{about}</p>}
      {children}
    </div>
  );
}

const said = (value: ReadColumn["first"]) =>
  typeof value === "number" ? amount(value) : (value ?? "");
/** The two that are easy to mix up. */
const AMOUNTS = ["per_client", "per_audit"];

function Columns({ sheet }: { sheet: OtherSheet }) {
  const { t } = useTranslation();
  const { columns } = howRead(sheet);
  const { difference_is, dates } = sheet.layout;
  const hasBoth = AMOUNTS.every((name) => name in sheet.layout.columns);
  return (
    <Part title={t("sheet.read.columns")} {...(hasBoth && { about: t("sheet.read.amounts") })}>
      <Table className="max-w-3xl border [&_td]:px-1.5 [&_th]:px-1.5 [&_th]:whitespace-normal sm:[&_td]:px-2 sm:[&_th]:px-2">
        <TableHeader>
          <TableRow>
            <TableHead>{t("sheet.read.header")}</TableHead>
            <TableHead>{t("sheet.read.means")}</TableHead>
            <TableHead>{t("sheet.read.first")}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {columns.map(({ letter, word, name, first }) => (
            <TableRow key={letter} className={cn(AMOUNTS.includes(name) && "font-medium")}>
              <TableCell className="whitespace-normal wrap-anywhere">
                {t("sheet.ask.cell", { cell: letter, text: word || t("sheet.ask.empty") })}
              </TableCell>
              <TableCell className="whitespace-normal">{meaning(t, name, word)}</TableCell>
              <TableCell className="whitespace-normal tabular-nums wrap-anywhere">
                {said(first)}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      {columns.some(({ name }) => !isOurs(name)) && <p>{t("sheet.read.own")}</p>}
      {difference_is && "difference" in sheet.layout.columns && (
        <p>
          {t("sheet.read.difference")}{" "}
          {t(
            difference_is === "per_client - per_audit"
              ? "sheet.ask.clientFirst"
              : "sheet.ask.auditFirst",
          )}
          .
        </p>
      )}
      {dates && (
        <p>{t(dates.startsWith("day") ? "sheet.read.dayFirst" : "sheet.read.monthFirst")}</p>
      )}
    </Part>
  );
}

/** Our name for it. What only this firm has is shown, but no rule is about it. */
const meaning = (t: TFunction, name: string, word: string) =>
  isOurs(name) ? capital(partName(t, name)) : t("sheet.own", { word });

/** So many cells of one part are named. */
const MOST_NAMED = 4;

function Parts({ sheet }: { sheet: OtherSheet }) {
  const { t } = useTranslation();
  const { parts } = howRead(sheet);
  const cellsOf = ({ cells }: ReadPart) =>
    cells.length > MOST_NAMED ? `${cells[0]} … ${cells.at(-1)}` : listOf(cells);
  return (
    // Its values are on the sheet right below, so this is for whoever doubts one of them.
    <details>
      <summary className="w-fit cursor-pointer font-medium">
        {t("sheet.read.parts", { count: parts.length })}
      </summary>
      <dl className="mt-2 grid max-w-3xl gap-x-6 gap-y-2 sm:grid-cols-2">
        {parts.map((part) => {
          const { name, word, values, day, cells } = part;
          return (
            <div key={name} className="min-w-0">
              <dt className="text-muted-foreground">
                {t("sheet.read.at", { part: meaning(t, name, word), cells: cellsOf(part) })}
                {cells.length === 0 && t("sheet.ask.empty")}
              </dt>
              <dd className="line-clamp-3 wrap-anywhere">
                {values.length > 0 ? values.map(said).join(" · ") : t("sheet.read.blank")}
                {day && ` ${t("sheet.read.day", { day: utcDate(day) })}`}
              </dd>
            </div>
          );
        })}
      </dl>
    </details>
  );
}

const MOST_UNUSED = 10;

function Unused({ cells, more }: NonNullable<OtherSheet["layout"]["unused"]>) {
  const { t } = useTranslation();
  const rest = cells.length - MOST_UNUSED + more;
  return (
    <ul className="max-w-3xl list-disc pl-5">
      {cells.slice(0, MOST_UNUSED).map(({ cell, value }) => (
        <li key={cell} className="wrap-anywhere">
          {t("sheet.ask.cell", { cell, text: said(value) })}
        </li>
      ))}
      {rest > 0 && <li>{t("sheet.read.more", { count: rest })}</li>}
    </ul>
  );
}
