/** Places in a piece of work that someone marks: a sentence, a cell, or a part where something
 * is missing. The same shape as a finding's place. Pure. */
import { placesOf } from "@groundwork/core";
import type { TFunction } from "i18next";
import { listOf } from "@/dates";
import type { AnyWork } from "../work/work-items";

export type { AnyWork };

export type Words = { start: number; end: number };
export type Place = {
  location: string;
  /** Null when something is missing there. */
  span: Words | { cells: string[] } | null;
};
export const CERTAINTIES = ["not_sure", "fairly_sure", "very_sure"] as const;
/** What someone says about a place they marked. */
export type About = { reason: string; certainty: (typeof CERTAINTIES)[number] };
export type Mark = Place & About & { id: string };

/** The parts where something can be missing. Always all of them, whatever the work holds. */
export const PARTS = {
  email: [
    { location: "email.body", name: "message" },
    { location: "email.footer", name: "end" },
    { location: "email.attachments", name: "attachments" },
  ],
  workpaper: [
    { location: "wp.lines", name: "lines" },
    { location: "wp.legend", name: "legend" },
  ],
} as const;

/** Those that something can be missing in here: not every firm has a legend on its sheets. */
export function partsOf(work: AnyWork) {
  const parts = PARTS[work.type];
  if (work.type !== "workpaper" || placesOf(work.content).has("legend")) return parts;
  return parts.filter(({ location }) => location !== "wp.legend");
}

const segmenter = new Intl.Segmenter("en", { granularity: "sentence" });

/** What can be chosen in a text: its sentences, and at most one line at a time. */
export function sentencesOf(text: string): Words[] {
  return [...text.matchAll(/[^\n]+/g)].flatMap(({ index, 0: line }) =>
    [...segmenter.segment(line)].flatMap(({ index: at, segment }) => {
      const words = segment.trim();
      if (!words) return [];
      const start = index + at + segment.indexOf(words);
      return [{ start, end: start + words.length }];
    }),
  );
}

export const isInSubject = ({ location }: Place) => location === "email.subject";
export const overlaps = (a: Words, b: Words) => a.start < b.end && b.start < a.end;
export const wordsOf = ({ span }: Place) => (span && "start" in span ? span : undefined);
export const cellsOf = ({ span }: Place) => (span && "cells" in span ? span.cells : []);

export const isSamePlace = (a: Place, b: Place) => {
  const [x, y] = [wordsOf(a), wordsOf(b)];
  if (x && y) return isInSubject(a) === isInSubject(b) && x.start === y.start && x.end === y.end;
  if (a.span === null || b.span === null) return a.span === b.span && a.location === b.location;
  return cellsOf(a).length > 0 && cellsOf(a).join() === cellsOf(b).join();
};

/** The words at a place in an email, or null. */
export function quoteOf(place: Place, work: AnyWork): string | null {
  const words = wordsOf(place);
  if (!words || work.type !== "email") return null;
  const { subject, body } = work.content;
  return (isInSubject(place) ? subject : body).slice(words.start, words.end);
}

/** Says where it is, never what is wrong there. */
export function nameOf(t: TFunction, place: Place, work: AnyWork): string {
  const words = quoteOf(place, work);
  if (words !== null) return t("marking.names.words", { words });
  const cells = cellsOf(place);
  if (cells.length > 0) {
    return t("marking.names.cell", { count: cells.length, cells: listOf(cells) });
  }
  return partName(t, place.location);
}

/** The name of a place in a text that may have changed since: `quote` has its words. */
export function nameOfMark(t: TFunction, place: Place & { quote: string | null }): string {
  if (wordsOf(place)) return t("marking.names.words", { words: place.quote ?? "" });
  const cells = cellsOf(place);
  if (cells.length > 0) {
    return t("marking.names.cell", { count: cells.length, cells: listOf(cells) });
  }
  return t("marking.names.missing", { part: partName(t, place.location) });
}

export function partName(t: TFunction, location: string): string {
  const parts = [...PARTS.email, ...PARTS.workpaper];
  const name = parts.find((part) => part.location === location)?.name;
  if (name) return t(`marking.parts.${name}`);
  return t(`marking.parts.${location === "email.subject" ? "subject" : "end"}`);
}
