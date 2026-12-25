/**
 * Marks on text (M4.6). A box to write in can't show marks itself, so they lie behind it: the
 * same text once more, invisible, with only its marks to see. The box stays a plain one.
 */
import {
  type ComponentProps,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
  useLayoutEffect,
  useRef,
} from "react";
import { useTranslation } from "react-i18next";
import { cn } from "@/lib/utils";
import type { Look } from "./conversations";
import type { Mark, Span } from "./marks";

type Kind = Mark["kind"];
/** A problem has a solid line, a question a dashed one and a "?", so colour isn't needed. */
const WORDS: Record<Kind, string> = {
  problem: "bg-amber-200/70 decoration-amber-700 decoration-solid",
  question: "bg-sky-200/60 decoration-sky-700 decoration-dashed",
};
const LINE: Record<Kind, string> = {
  problem: "border-amber-600 border-solid",
  question: "border-sky-700 border-dashed",
};
/** Its conversation waits, or an admin decides about it: only the line stays. */
const LIGHT = "bg-transparent decoration-1";
const CHOSEN = "ring-2 ring-foreground/60";
/** The conversation's number. Drawn by CSS, so the text stays the junior's own words. */
export const NUMBER =
  "before:absolute before:z-10 before:rounded-full before:border before:bg-background before:px-1 before:text-[10px] before:leading-3.5 before:font-bold before:text-foreground before:content-[attr(data-number)]";
export const numbersOf = (marks: { look?: Look }[]) =>
  [...new Set(marks.flatMap(({ look }) => look?.number ?? []))].join(" ");

type Spot = { id: string; kind: Kind; span: Span; look?: Look };
/** The marks on the words of one field. */
const spotsIn = (field: Mark["field"], marks: Mark[]): Spot[] =>
  marks.flatMap(({ id, kind, span, field: at, look }) =>
    span && at === field ? [{ id, kind, span, ...(look && { look }) }] : [],
  );
/** The marks of a field at a place in its text: where someone clicked. */
export const marksAt = (field: Mark["field"], marks: Mark[], at: number | null) =>
  spotsIn(field, marks)
    .filter(({ span }) => at !== null && span[0] <= at && at <= span[1])
    .map(({ id }) => id);

/** Gets the findings whose mark was chosen. */
type OnChoose = (findingIds: string[]) => void;

/** The text with its marks. Marks may overlap: a problem shows over a question. */
function MarkedText({
  text,
  spots,
  onChoose,
}: {
  text: string;
  spots: Spot[];
  /** With it, marks can get the focus and can be chosen. */
  onChoose?: OnChoose | undefined;
}) {
  const edges = new Set([0, text.length, ...spots.flatMap(({ span }) => span)]);
  const cuts = [...edges].sort((a, b) => a - b);
  return cuts.slice(0, -1).map((start, i) => {
    const end = cuts[i + 1] ?? text.length;
    const here = spots.filter(({ span }) => span[0] <= start && end <= span[1]);
    if (here.length === 0) return text.slice(start, end);
    const kind = here.some((spot) => spot.kind === "problem") ? "problem" : "question";
    const endsHere = here.some((spot) => spot.kind === "question" && spot.span[1] === end);
    const number = numbersOf(here.filter(({ span }) => span[0] === start));
    const choose = () => onChoose?.(here.map(({ id }) => id));
    const onKeyDown = (event: KeyboardEvent) => event.key === "Enter" && choose();
    return (
      <mark
        key={start}
        data-mark={here.map(({ id }) => id).join(" ")}
        data-kind={kind}
        {...(number && { "data-number": number })}
        {...(onChoose ? { tabIndex: -1, onClick: choose, onKeyDown } : {})}
        className={cn(
          "relative scroll-my-20 rounded-xs text-inherit underline decoration-2 underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-ring",
          WORDS[kind],
          here.every(({ look }) => look?.light) && LIGHT,
          here.some(({ look }) => look?.isChosen) && CHOSEN,
          number && `${NUMBER} before:-top-2.5 before:-left-2`,
        )}
      >
        {text.slice(start, end)}
        {endsHere && <NotSure />}
      </mark>
    );
  });
}

/** Takes no room, so the text around it stays where it is. */
function NotSure() {
  return (
    <span aria-hidden="true" className="relative">
      <span className="absolute -top-2 -left-1 size-3.5 rounded-full bg-sky-700 text-center text-[10px] leading-3.5 font-bold text-white select-none">
        ?
      </span>
    </span>
  );
}

type Box = HTMLTextAreaElement | HTMLInputElement;
/** What decides where a letter is. */
const SAME_AS_THE_BOX = [
  ...["font", "letterSpacing", "wordSpacing", "lineHeight", "textIndent", "textAlign", "tabSize"],
  ...["paddingTop", "paddingRight", "paddingBottom", "paddingLeft"],
] as const;

/** Above and below the one line of a box, in pixels: a mark's number is higher than the line. */
const ROOM = 8;

type LayerProps = {
  text: string;
  spots: Spot[];
  box: RefObject<Box | null>;
  /** The box has one line, which moves sideways. */
  isLine: boolean;
};

/** Lies behind a box that it shares a positioned parent with. */
function MarkingLayer({ text, spots, box, isLine }: LayerProps) {
  const layer = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const [over, under] = [box.current, layer.current];
    if (!over || !under) return;
    const scroll = () => {
      under.scrollTop = over.scrollTop;
      under.scrollLeft = over.scrollLeft;
    };
    const layOut = () => {
      const style = getComputedStyle(over) as unknown as Record<string, string>;
      for (const name of SAME_AS_THE_BOX) {
        (under.style as unknown as Record<string, string>)[name] = style[name] ?? "";
      }
      // Without borders and the scroll bar, which can come and go with the text. A one-line box
      // has no scroll bar, and Chrome counts its padding as a part of its border.
      const border = Number.parseFloat(style.borderLeftWidth ?? "") || 0;
      const room = isLine ? ROOM : 0;
      under.style.top = `${over.offsetTop + over.clientTop - room}px`;
      under.style.left = `${over.offsetLeft + (isLine ? border : over.clientLeft)}px`;
      under.style.width = `${isLine ? over.offsetWidth - 2 * border : over.clientWidth}px`;
      under.style.height = `${over.clientHeight + 2 * room}px`;
      scroll();
    };
    layOut();
    // A one-line box moves its text without always saying so.
    const events = ["scroll", "input", "keyup", "select", "blur", "focus"] as const;
    for (const event of events) over.addEventListener(event, scroll);
    const observer = typeof ResizeObserver === "undefined" ? undefined : new ResizeObserver(layOut);
    observer?.observe(over);
    return () => {
      for (const event of events) over.removeEventListener(event, scroll);
      observer?.disconnect();
    };
  });

  return (
    <div
      ref={layer}
      aria-hidden="true"
      data-layer=""
      className={cn(
        "pointer-events-none absolute overflow-hidden text-transparent",
        isLine ? "flex items-center whitespace-pre" : "wrap-break-word whitespace-pre-wrap",
      )}
    >
      <div className={isLine ? "min-w-max" : undefined}>
        <MarkedText text={text} spots={spots} />
        {/* An empty last line has no height without a character in it. */}
        {"\u200b"}
      </div>
    </div>
  );
}

type LineProps = { here: Mark[]; at: "beside" | "below"; onChoose?: OnChoose | undefined };

/** A line beside or below a place that has no words to mark. Its number leads to the
 * conversation; with the keyboard, the list of places does. */
function PlaceLine({ here, at, onChoose }: LineProps) {
  const { t } = useTranslation();
  const [first] = here;
  if (!first) return null;
  const kind = here.find((mark) => mark.kind === "problem")?.kind ?? first.kind;
  const isBeside = at === "beside";
  const isLight = here.every(({ look }) => look?.light);
  const isChosen = here.some(({ look }) => look?.isChosen);
  const numbered = here
    .filter(
      ({ look }, i) =>
        look?.number && here.findIndex((one) => one.look?.number === look.number) === i,
    )
    .sort((a, b) => (a.look?.number ?? 0) - (b.look?.number ?? 0));
  return (
    <>
      <span
        aria-hidden="true"
        data-line={at}
        data-kind={kind}
        data-line-of={here.map(({ id }) => id).join(" ")}
        className={cn(
          "pointer-events-none absolute scroll-my-20",
          isBeside ? "inset-y-0 -left-2 border-l-4" : "inset-x-0 -bottom-2 border-b-4",
          LINE[kind],
          isLight && (isBeside ? "border-l-2" : "border-b-2"),
          isChosen && "border-foreground/60",
        )}
      />
      <span
        className={cn(
          "absolute z-10 flex gap-0.5",
          isBeside ? "top-1 -left-3.5 flex-col" : "-bottom-4 left-0",
        )}
      >
        {onChoose &&
          numbered.map(({ id, look }) => (
            <button
              key={id}
              type="button"
              tabIndex={-1}
              aria-label={t("work.mentor.mark", { number: look?.number })}
              className="cursor-pointer rounded-full border bg-background px-1 text-[10px] leading-3.5 font-bold"
              onClick={() => onChoose([id])}
            >
              {look?.number}
            </button>
          ))}
      </span>
    </>
  );
}

type PlaceProps = {
  marks: Mark[];
  field: Mark["field"];
  onChoose?: OnChoose | undefined;
  children: ReactNode;
};

/** One field with a line for what is marked as a whole. */
function MarkedPlace({
  marks,
  field,
  onChoose,
  children,
  ...rest
}: PlaceProps & Omit<ComponentProps<"div">, "children">) {
  const here = marks.filter((mark) => mark.field === field && !mark.span);
  const isEnd = (mark: Mark) => mark.place === "end";
  return (
    <div {...rest} className="relative grid min-w-0 outline-none">
      {children}
      <PlaceLine at="beside" here={here.filter((mark) => !isEnd(mark))} onChoose={onChoose} />
      <PlaceLine at="below" here={here.filter(isEnd)} onChoose={onChoose} />
    </div>
  );
}

type BoxProps = PlaceProps & Pick<LayerProps, "box"> & { text?: string; isLine?: boolean };

/** Around a box to write in, which has to be `relative` to lie above its marks. */
export function MarkedBox({ text, box, isLine = false, children, ...place }: BoxProps) {
  const spots = spotsIn(place.field, place.marks);
  return (
    <MarkedPlace {...place}>
      {text !== undefined && spots.length > 0 && (
        <MarkingLayer text={text} spots={spots} box={box} isLine={isLine} />
      )}
      {children}
    </MarkedPlace>
  );
}

/** Text that can't be changed any more. */
export function MarkedReading({
  text,
  marks,
  field,
  onChoose = () => {},
}: Omit<PlaceProps, "children"> & { text: string }) {
  return (
    <MarkedPlace marks={marks} field={field} onChoose={onChoose} data-field={field} tabIndex={-1}>
      <span>
        <MarkedText text={text} spots={spotsIn(field, marks)} onChoose={onChoose} />
      </span>
    </MarkedPlace>
  );
}

/** Brings a mark into sight and leaves the focus where it is. */
export function showMark(id: string) {
  const name = CSS.escape(id);
  document
    .querySelector(`[data-mark~="${name}"], [data-line-of~="${name}"]`)
    ?.scrollIntoView?.({ block: "nearest" });
}

/** Puts the focus on a mark in text that can't be changed. */
export function goToReading({ id, field }: Mark) {
  const target =
    document.querySelector<HTMLElement>(`[data-mark~="${CSS.escape(id)}"]`) ??
    document.querySelector<HTMLElement>(`[data-field="${field}"]`);
  target?.focus();
}

/** Selects the marked words in a box, so the junior sees them and can type at once. */
export function goToBox(box: Box | null, { id, span, place }: Mark) {
  if (!box) return;
  const at = place === "end" ? box.value.length : 0;
  box.focus();
  box.setSelectionRange(...(span ?? [at, at]));
  // The browser brings the box into sight, but not the words in it.
  const mark = box.parentElement?.querySelector(`[data-mark~="${CSS.escape(id)}"]`);
  mark?.scrollIntoView?.({ block: "center" });
}
