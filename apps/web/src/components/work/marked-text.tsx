/**
 * Marks on text (M4.6). A box to write in can't show marks itself, so they lie behind it: the
 * same text once more, invisible, with only its marks to see. The box stays a plain one.
 */
import {
  type ComponentProps,
  type ReactNode,
  type RefObject,
  useLayoutEffect,
  useRef,
} from "react";
import { cn } from "@/lib/utils";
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

type Spot = { id: string; kind: Kind; span: Span };
/** The marks on the words of one field. */
const spotsIn = (field: Mark["field"], marks: Mark[]): Spot[] =>
  marks.flatMap(({ id, kind, span, field: at }) =>
    span && at === field ? [{ id, kind, span }] : [],
  );

/** The text with its marks. Marks may overlap: a problem shows over a question. */
function MarkedText({
  text,
  spots,
  reachable = false,
}: {
  text: string;
  spots: Spot[];
  /** Marks can get the focus. */
  reachable?: boolean;
}) {
  const edges = new Set([0, text.length, ...spots.flatMap(({ span }) => span)]);
  const cuts = [...edges].sort((a, b) => a - b);
  return cuts.slice(0, -1).map((start, i) => {
    const end = cuts[i + 1] ?? text.length;
    const here = spots.filter(({ span }) => span[0] <= start && end <= span[1]);
    if (here.length === 0) return text.slice(start, end);
    const kind = here.some((spot) => spot.kind === "problem") ? "problem" : "question";
    const endsHere = here.some((spot) => spot.kind === "question" && spot.span[1] === end);
    return (
      <mark
        key={start}
        data-mark={here.map(({ id }) => id).join(" ")}
        data-kind={kind}
        {...(reachable ? { tabIndex: -1 } : {})}
        className={cn(
          "rounded-xs text-inherit underline decoration-2 underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-ring",
          WORDS[kind],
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
      // Without borders and the scroll bar, which can come and go with the text.
      under.style.top = `${over.offsetTop + over.clientTop}px`;
      under.style.left = `${over.offsetLeft + over.clientLeft}px`;
      under.style.width = `${over.clientWidth}px`;
      under.style.height = `${over.clientHeight}px`;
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

/** A line beside or below a place that has no words to mark. */
function PlaceLine({ kind, at }: { kind: Kind | undefined; at: "beside" | "below" }) {
  if (!kind) return null;
  return (
    <span
      aria-hidden="true"
      data-line={at}
      data-kind={kind}
      className={cn(
        "pointer-events-none absolute",
        at === "beside" ? "inset-y-0 -left-2 border-l-4" : "inset-x-0 -bottom-2 border-b-4",
        LINE[kind],
      )}
    />
  );
}

type PlaceProps = { marks: Mark[]; field: Mark["field"]; children: ReactNode };

/** One field with a line for what is marked as a whole. */
function MarkedPlace({ marks, field, children, ...rest }: PlaceProps & ComponentProps<"div">) {
  const kindOf = (isHere: (mark: Mark) => boolean) => {
    const here = marks.filter((mark) => mark.field === field && !mark.span && isHere(mark));
    return here.find((mark) => mark.kind === "problem")?.kind ?? here[0]?.kind;
  };
  return (
    <div {...rest} className="relative grid min-w-0 outline-none">
      {children}
      <PlaceLine at="beside" kind={kindOf((mark) => mark.place !== "end")} />
      <PlaceLine at="below" kind={kindOf((mark) => mark.place === "end")} />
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
}: Omit<PlaceProps, "children"> & { text: string }) {
  return (
    <MarkedPlace marks={marks} field={field} data-field={field} tabIndex={-1}>
      <span>
        <MarkedText text={text} spots={spotsIn(field, marks)} reachable />
      </span>
    </MarkedPlace>
  );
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
