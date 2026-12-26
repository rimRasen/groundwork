/**
 * An email or a workpaper to read, with places in it marked, or to be marked (M15.2). Where
 * places can be chosen, a text is a row of sentences and a sheet a grid of cells. Each is one
 * stop of the Tab key; the arrow keys move inside, and Enter or the space bar chooses.
 */
import { placeOf } from "@groundwork/core";
import { type KeyboardEvent, useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { cn } from "@/lib/utils";
import { rowsAsFound } from "../work/any-rows";
import { EmailText } from "../work/email-text";
import { NUMBER } from "../work/marked-text";
import { type CellExtras, Sheet } from "../work/sheet";
import {
  type AnyWork,
  cellsOf,
  isInSubject,
  overlaps,
  type Place,
  sentencesOf,
  type Words,
  wordsOf,
} from "./places";

/** `mine` says only that it is marked. The others tell after a review what it was; they differ
 * in the line too, not only in colour. */
export type Look = "mine" | "found" | "missed" | "fine";
export type Shown = { id: string; place: Place; number: number; look: Look };

const TEXT: Record<Look, string> = {
  mine: "bg-sky-100 underline decoration-sky-700 decoration-2 dark:bg-sky-900/60 dark:decoration-sky-300",
  found:
    "bg-amber-100 underline decoration-amber-700 decoration-2 dark:bg-amber-900/50 dark:decoration-amber-300",
  missed:
    "bg-amber-100 underline decoration-amber-700 decoration-dashed decoration-2 dark:bg-amber-900/50 dark:decoration-amber-300",
  fine: "underline decoration-muted-foreground decoration-1",
};
const CELL: Record<Look, string> = {
  mine: "bg-sky-100 outline-2 outline-sky-700 dark:bg-sky-900/60 dark:outline-sky-300",
  found: "bg-amber-100 outline-2 outline-amber-700 dark:bg-amber-900/50 dark:outline-amber-300",
  missed:
    "bg-amber-100 outline-2 outline-amber-700 outline-dashed dark:bg-amber-900/50 dark:outline-amber-300",
  fine: "outline-1 outline-muted-foreground",
};
/** Where several meet, a problem shows over a place that was fine. */
const FIRST: Look[] = ["missed", "found", "mine", "fine"];
const lookOf = (here: Shown[]) => FIRST.find((look) => here.some((one) => one.look === look));
const numbersOf = (here: Shown[]) => [...new Set(here.map(({ number }) => number))].join(" ");

type Props = {
  work: AnyWork;
  shown: Shown[];
  /** With it, places can be chosen. */
  onPick?: ((place: Place) => void) | undefined;
};

export function MarkedWork({ work, shown, onPick }: Props) {
  const { t } = useTranslation();
  const howId = useId();
  return (
    <div className="grid min-w-0 gap-3">
      {onPick && (
        <p id={howId} className="text-sm text-muted-foreground">
          {t(`marking.how.${work.type}`)}
        </p>
      )}
      {work.type === "workpaper" ? (
        <MarkedSheet content={work.content} shown={shown} onPick={onPick} />
      ) : (
        <EmailText
          content={work.content}
          field={(field, text) =>
            field === "attachments" ? (
              text
            ) : (
              <Sentences
                text={text}
                label={t(field === "subject" ? "marking.subject" : "marking.message")}
                howId={howId}
                shown={shown.filter(({ place }) => isInSubject(place) === (field === "subject"))}
                // A subject is one thing, however many sentences it looks like.
                units={field === "subject" ? [{ start: 0, end: text.length }] : sentencesOf(text)}
                onPick={onPick && ((span) => onPick({ location: `email.${field}`, span }))}
              />
            )
          }
        />
      )}
    </div>
  );
}

const isPress = (event: KeyboardEvent) => event.key === "Enter" || event.key === " ";

type SentencesProps = {
  text: string;
  label: string;
  howId: string;
  shown: Shown[];
  units: Words[];
  onPick?: ((span: Words) => void) | undefined;
};

function Sentences({ text, label, howId, shown, units, onPick }: SentencesProps) {
  const { t } = useTranslation();
  const [active, setActive] = useState(0);
  const onKeyDown = (event: KeyboardEvent<HTMLElement>, i: number) => {
    const last = units.length - 1;
    const to = {
      ...{ ArrowDown: i + 1, ArrowRight: i + 1, ArrowUp: i - 1, ArrowLeft: i - 1 },
      ...{ Home: 0, End: last },
    }[event.key];
    if (to === undefined) return;
    event.preventDefault();
    const all = event.currentTarget
      .closest("[role=group]")
      ?.querySelectorAll<HTMLElement>("[data-unit]");
    all?.[Math.min(Math.max(to, 0), last)]?.focus();
  };
  const seen = new Set<string>();
  const content = units.map((unit, i) => {
    const here = shown.filter(({ place }) => {
      const words = wordsOf(place);
      return words && overlaps(words, unit);
    });
    const look = lookOf(here);
    // The number stands where a mark starts, also if it goes on over several sentences.
    const starting = here.filter(({ id }) => !seen.has(id));
    for (const { id } of starting) seen.add(id);
    const number = numbersOf(starting);
    const before = text.slice(units[i - 1]?.end ?? 0, unit.start);
    const pick = () => onPick?.(unit);
    return (
      <span key={unit.start}>
        {before}
        <span
          data-unit={unit.start}
          {...(number && { "data-number": number })}
          {...(here.length > 0 && { "data-shown": here.map(({ id }) => id).join(" ") })}
          {...(onPick
            ? {
                role: "button",
                tabIndex: i === active ? 0 : -1,
                onFocus: () => setActive(i),
                onClick: pick,
                onKeyDown: (event) => {
                  if (!isPress(event)) return onKeyDown(event, i);
                  event.preventDefault();
                  pick();
                },
              }
            : here.length > 0 && { tabIndex: -1 })}
          className={cn(
            "relative scroll-my-24 rounded-xs underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-ring",
            onPick && "cursor-pointer hover:bg-muted",
            look && TEXT[look],
            number && `${NUMBER} before:-top-2.5 before:-left-2`,
          )}
        >
          {text.slice(unit.start, unit.end)}
          {here.length > 0 && (
            <span className="sr-only"> {t("marking.marked", { number: numbersOf(here) })}</span>
          )}
        </span>
      </span>
    );
  });
  return (
    // biome-ignore lint/a11y/useSemanticElements: a fieldset is for forms, and this is a text
    <span role="group" aria-label={label} {...(onPick && { "aria-describedby": howId })}>
      {content}
      {text.slice(units.at(-1)?.end ?? 0)}
    </span>
  );
}

type SheetProps = {
  content: Extract<AnyWork, { type: "workpaper" }>["content"];
  shown: Shown[];
  onPick?: ((place: Place) => void) | undefined;
};

function MarkedSheet({ content, shown, onPick }: SheetProps) {
  const { t } = useTranslation();
  const [last, setActive] = useState<string>();
  const active = stopOf(content, last);
  const extras: CellExtras = (cell) => {
    const here = shown.filter(({ place }) => cellsOf(place).includes(cell));
    const look = lookOf(here);
    const number = numbersOf(here);
    // Where in the sheet it is, the server works out.
    const pick = () => onPick?.({ location: "wp.lines", span: { cells: [cell] } });
    return {
      className: cn(
        "scroll-m-16 -outline-offset-2",
        onPick && "cursor-pointer hover:bg-muted",
        (onPick || look) && "focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
        look && `relative ${CELL[look]}`,
        number &&
          `${NUMBER} before:top-0.5 before:right-0.5 [&.text-right]:before:right-auto [&.text-right]:before:left-0.5`,
      ),
      ...(number && { "data-number": number }),
      ...(look && {
        "data-shown": here.map(({ id }) => id).join(" "),
        tabIndex: -1,
        children: <span className="sr-only"> {t("marking.marked", { number })}</span>,
      }),
      ...(onPick && {
        tabIndex: cell === active ? 0 : -1,
        onFocus: () => setActive(cell),
        onClick: pick,
        onKeyDown: (event) => {
          const next = isPress(event) ? undefined : neighbour(event.currentTarget, event.key);
          if (!next && !isPress(event)) return;
          event.preventDefault();
          if (next) next.focus();
          else pick();
        },
      }),
    };
  };
  return (
    <Sheet
      content={content}
      extras={extras}
      {...(onPick && { role: "grid", label: t("marking.sheet") })}
    />
  );
}

/** The cell that the Tab key stops at: the last one that had the focus, or the first that can be
 * chosen. In another layout a new version can have its parts elsewhere. */
function stopOf({ layout, ...content }: SheetProps["content"], last: string | undefined) {
  if (!layout) return last ?? "A1";
  const { rows } = rowsAsFound({ ...content, layout });
  const parts = rows.flatMap(({ cells }) => cells).filter(({ isPart }) => isPart);
  return (parts.find(({ cell }) => cell === last) ?? parts[0])?.cell;
}

/** The cell that an arrow key leads to. Long text takes several columns as one cell. */
function neighbour(cell: HTMLElement, key: string): HTMLElement | undefined {
  const cellsIn = (row: Element | undefined) => [
    ...(row?.querySelectorAll<HTMLElement>("[data-cell][tabindex]") ?? []),
  ];
  const row = cell.closest("tr");
  const own = cellsIn(row ?? undefined);
  const at = own.indexOf(cell);
  if (key === "ArrowRight") return own[at + 1];
  if (key === "ArrowLeft") return own[at - 1];
  if (key === "Home") return own[0];
  if (key === "End") return own.at(-1);
  if (key !== "ArrowDown" && key !== "ArrowUp") return undefined;
  const rows = [...(cell.closest("tbody")?.children ?? [])].filter(
    (one) => cellsIn(one).length > 0,
  );
  const to = cellsIn(rows[rows.indexOf(row as Element) + (key === "ArrowDown" ? 1 : -1)]);
  // The same column, or the text from further left that goes on over it.
  const column = columnOf(cell);
  return to.findLast((one) => columnOf(one) <= column) ?? to[0];
}

const columnOf = ({ dataset }: HTMLElement) => placeOf(dataset.cell ?? "A1").column;

/** Puts the focus on a shown place. False when it has no words or cells. */
export function goToShown(id: string): boolean {
  const target = document.querySelector<HTMLElement>(`[data-shown~="${CSS.escape(id)}"]`);
  target?.focus();
  target?.scrollIntoView?.({ block: "center", inline: "nearest" });
  return Boolean(target);
}
