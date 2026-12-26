/** One workpaper: the uploaded sheet to read, and ways to bring a new version of it: uploading
 * it again, or following the file (M3.9). */
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ApiError } from "@/api";
import { Sharing } from "@/components/manager-view/sharing";
import { QuickMarking } from "@/components/marking/quick-marking";
import { MissedProblems } from "@/components/missed/missed-problems";
import { listOf } from "@/dates";
import type en from "@/locales/en.json";
import type { FoundPlace } from "./conversations";
import { FollowLine } from "./follow-line";
import { ItemFrame } from "./item-frame";
import { isCompared, isNewer, type MarkedCells, markedCells, marksOn } from "./marked-cells";
import { Sheet } from "./sheet";
import { SheetReading } from "./sheet-reading";
import { NewVersion } from "./upload-workpaper";
import { useCheck } from "./use-check";
import { useConversations } from "./use-conversations";
import { isInTheMiddle, useFollowing } from "./use-following";
import { useLookFirst } from "./use-look-first";
import {
  forOthers,
  type Item,
  isLocked,
  readItem,
  type WorkpaperContent,
  type WorkpaperItem,
  workItemQuery,
  workOf,
} from "./work-items";

/** i18next reads a dot in a key as a step down, so these keys have dashes. */
type PartKey = keyof (typeof en)["work"]["check"]["places"]["parts"];
const cellsIn = (places: { cells: string[] }[]) => [
  ...new Set(places.flatMap(({ cells }) => cells)),
];

export function WorkpaperPage({
  item,
  content,
  personId,
}: {
  item: WorkpaperItem;
  content: WorkpaperContent;
  personId: string;
}) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  // An object, so that a second new version is news again.
  const [replaced, setReplaced] = useState<object>();
  const sheet = useRef<HTMLDivElement>(null);
  const notice = useRef<HTMLParagraphElement>(null);
  const followLine = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (replaced) notice.current?.focus();
  }, [replaced]);
  const { queryKey } = workItemQuery(item.id);
  async function readAgain(): Promise<void> {
    const stored = await readItem(item.id).catch(() => undefined);
    if (stored) await takeIn(stored);
    // Says why it can't be read.
    else await queryClient.refetchQueries({ queryKey });
  }
  /** Shows what is stored, together with the marks that still stand in it (M3.10). */
  function takeIn(stored: Item): Promise<void> {
    return check.takeIn(
      () => queryClient.setQueryData(queryKey, stored),
      (view) => stored.type !== "workpaper" || isCompared(view, stored),
    );
  }
  async function onDone() {
    await readAgain();
    setReplaced({});
  }
  const look = useLookFirst(
    { type: "workpaper", content },
    `groundwork:look:${personId}:${item.id}`,
  );
  const check = useCheck({
    item,
    // The stored sheet is checked, so it has to be the one on the page.
    prepare: async (action) => {
      const preparedOf = (updatedAt: string, content: WorkpaperContent) => ({
        updatedAt,
        marks: look.marksIn({ type: "workpaper", content }),
      });
      if (isLocked(item.state)) return preparedOf(item.updatedAt, content);
      // A file that is followed can have been saved a moment ago.
      const version = (await following?.settle(action)) ?? item.updatedAt;
      const stored = await readItem(item.id);
      const work = workOf(stored);
      if (stored.updatedAt === version && work?.type === "workpaper") {
        return preparedOf(version, work.content);
      }
      await takeIn(stored);
      throw new ApiError("changed_elsewhere");
    },
    onAnswer: look.clear,
    onChecked: readAgain,
  });
  /** The marks on the page, for what happens after the next one is drawn. */
  const drawn = useRef<MarkedCells[]>([]);
  const { following, isOn } = useFollowing({
    ...{ personId, item },
    hold: () => {
      // They belong to the sheet on the page, so a new version would take them away.
      if (check.isFirst && look.marks.length > 0) return "marks";
      const isRunning = check.isChecking || check.view?.status === "running";
      return isRunning || look.isMarking || isInTheMiddle() ? "busy" : undefined;
    },
    readAgain: async () => {
      const focused = document.activeElement;
      if (!sheet.current?.contains(focused)) return readAgain();
      const cell = focused?.closest<HTMLElement>("[data-cell]")?.dataset.cell ?? "";
      const held = drawn.current.find(({ cells }) => cells.includes(cell));
      await readAgain();
      requestAnimationFrame(() => {
        const { activeElement } = document;
        // Somebody went on elsewhere in the meantime.
        if (activeElement !== focused && activeElement !== document.body) return;
        // A mark that stays keeps the focus, also in another row. One that goes gives it away.
        const now = drawn.current.find(({ id }) => id === held?.id);
        const place = now?.cells[held?.cells.indexOf(cell) ?? 0];
        if (place) cellAt(place)?.focus();
        else if (held || activeElement === document.body) followLine.current?.focus();
      });
    },
  });
  const isOld = isNewer(check.view, item);
  const conversations = useConversations(check);
  const placed = marksOn(check.view, item, content);
  const marks = conversations.dress(placed);
  useLayoutEffect(() => {
    drawn.current = marks;
  });
  const placedOf = (findings: FoundPlace[]) =>
    placed.filter(({ id }) => findings.some((one) => one.id === id));
  /** Without a cell, the sheet doesn't have what the rule is about. */
  const nameOf = (cells: string[], location?: string) =>
    cells.length === 0
      ? t("work.check.places.notThere", { part: partName(location) })
      : t("work.check.places.cells", { count: cells.length, cells: listOf(cells) });
  const partName = (location = "wp.lines") =>
    t(`work.check.places.parts.${location.replaceAll(".", "-") as PartKey}`);
  const cellAt = (cell: string | undefined) =>
    sheet.current?.querySelector<HTMLElement>(`[data-cell="${cell}"]`);
  const cellOf = (findingId: string) => cellAt(marks.find(({ id }) => id === findingId)?.cells[0]);
  const locationOf = (findingId: string) =>
    check.view?.findings.find(({ id }) => id === findingId)?.location;
  const places = marks.filter(conversations.isListed).map(({ id, kind, cells }) => ({
    key: cells.length > 0 ? [kind, ...cells].join() : id,
    name: nameOf(cells, locationOf(id)),
    unsure: kind === "question",
    goTo: () => {
      conversations.chooseMark([id]);
      cellOf(id)?.focus();
    },
  }));
  const { reference, title } = content.header;
  const name = [reference, title].filter(Boolean).join(" ") || t("work.untitled.workpaper");
  // Stays after a new version, whose notice gets the focus instead of the heading.
  const [tab] = useState(name);
  return (
    <ItemFrame
      title={name}
      tab={tab}
      item={item}
      coaching={{
        check,
        conversations,
        look,
        places,
        work: {
          nameOf: (findings: FoundPlace[]) => {
            const still = placedOf(findings);
            const [first] = findings;
            if (still.length > 0) return nameOf(cellsIn(still), first?.location);
            const name = nameOf(cellsIn(markedCells(findings, content)), first?.location);
            // Its address can be another line's in this version.
            return isOld ? t("work.check.places.earlier", { name }) : name;
          },
          movedTo: (findings) => {
            const still = placedOf(findings);
            const were = cellsIn(
              markedCells(findings, content).filter(({ id }) => still.some((one) => one.id === id)),
            );
            const now = cellsIn(still);
            return isOld && now.join() !== were.join() ? listOf(now) : undefined;
          },
          marked: marks,
          isReplaced: isOld,
          goTo: (id) => cellOf(id)?.focus(),
          show: (id) => cellOf(id)?.scrollIntoView?.({ block: "nearest", inline: "nearest" }),
        },
        onDeleted: look.clear,
      }}
      actions={
        <NewVersion
          wasAsked={(content.layout?.answers?.length ?? 0) > 0}
          id={item.id}
          onDone={() => void onDone()}
        />
      }
      below={
        <MissedProblems
          workItemId={item.id}
          work={{ type: "workpaper", content }}
          check={check}
          isChecked={!isOld}
        />
      }
    >
      {replaced && (
        <p ref={notice} tabIndex={-1} className="text-sm outline-none">
          {t("work.newVersion.done")}
        </p>
      )}
      {following && <FollowLine ref={followLine} following={following} />}
      {!isLocked(item.state) && (
        <p className="text-sm text-muted-foreground">
          {t(isOn ? "work.follow.readOnly" : "work.sheet.readOnly")}
        </p>
      )}
      <SheetReading
        item={item}
        content={content}
        isOpen={check.isFirst && !look.isMarking && !isLocked(item.state)}
      />
      <div ref={sheet} className="min-w-0">
        {check.isFirst && look.isMarking ? (
          <QuickMarking {...look} />
        ) : (
          <Sheet content={content} marks={marks} onChoose={conversations.chooseMark} />
        )}
      </div>
      {item.aiAssisted && <p className="text-sm">{t("work.aiAssisted")}</p>}
      {item.submittedAt && (
        <Sharing
          workItemId={item.id}
          work={{ type: "workpaper", title, content: forOthers(content), note: "" }}
          isPart={(content.layout?.unused?.cells.length ?? 0) > 0}
        />
      )}
    </ItemFrame>
  );
}
