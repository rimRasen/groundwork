/** One workpaper: the uploaded sheet to read, and ways to bring a new version of it: uploading
 * it again, or following the file (M3.9). */
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ApiError } from "@/api";
import { Sharing } from "@/components/manager-view/sharing";
import { QuickMarking } from "@/components/marking/quick-marking";
import { MissedProblems } from "@/components/missed/missed-problems";
import { listOf } from "@/dates";
import type { FoundPlace } from "./conversations";
import { FollowLine } from "./follow-line";
import { ItemFrame } from "./item-frame";
import { markedCells } from "./marked-cells";
import { Sheet } from "./sheet";
import { NewVersion } from "./upload-workpaper";
import { useCheck } from "./use-check";
import { useConversations } from "./use-conversations";
import { isInTheMiddle, useFollowing } from "./use-following";
import { useLookFirst } from "./use-look-first";
import {
  isLocked,
  readItem,
  type WorkpaperContent,
  type WorkpaperItem,
  workItemQuery,
} from "./work-items";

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
  const readAgain = () => queryClient.refetchQueries({ queryKey });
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
      if (stored.updatedAt === version && stored.type === "workpaper" && stored.content) {
        return preparedOf(version, stored.content);
      }
      queryClient.setQueryData(queryKey, stored);
      throw new ApiError("changed_elsewhere");
    },
    onAnswer: look.clear,
    onChecked: readAgain,
  });
  const { following, isOn } = useFollowing({
    ...{ personId, item },
    hold: () => {
      // They belong to the sheet on the page, so a new version would take them away.
      if (check.isFirst && look.marks.length > 0) return "marks";
      const isRunning = check.isChecking || check.view?.status === "running";
      return isRunning || look.isMarking || isInTheMiddle() ? "busy" : undefined;
    },
    readAgain: async () => {
      const wasInSheet = sheet.current?.contains(document.activeElement);
      await readAgain();
      // The marks are gone, and the focus with them.
      if (!wasInSheet) return;
      requestAnimationFrame(() => {
        if (document.activeElement === document.body) followLine.current?.focus();
      });
    },
  });
  // A new version is another sheet: nobody checked it yet, so nothing in it is marked.
  const isOld = item.state === "draft" || check.view?.revision !== item.revision;
  const conversations = useConversations(check);
  const marks = conversations.dress(
    check.view && !isOld ? markedCells(check.view.findings, content) : [],
  );
  const nameOf = (cells: string[]) =>
    t("work.check.places.cells", { count: cells.length, cells: listOf(cells) });
  const cellOf = (findingId: string) => {
    const [cell] = marks.find(({ id }) => id === findingId)?.cells ?? [];
    return sheet.current?.querySelector<HTMLElement>(`[data-cell="${cell}"]`);
  };
  const places = marks.filter(conversations.isListed).map(({ id, kind, cells }) => ({
    key: [kind, ...cells].join(),
    name: nameOf(cells),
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
            const cells = markedCells(findings, content).flatMap((mark) => mark.cells);
            return nameOf([...new Set(cells)]);
          },
          marked: marks,
          isReplaced: isOld,
          goTo: (id) => cellOf(id)?.focus(),
          show: (id) => cellOf(id)?.scrollIntoView?.({ block: "nearest", inline: "nearest" }),
        },
        onDeleted: look.clear,
      }}
      actions={<NewVersion id={item.id} onDone={() => void onDone()} />}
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
      <div ref={sheet} className="min-w-0">
        {check.isFirst && look.isMarking ? (
          <QuickMarking {...look} />
        ) : (
          <Sheet content={content} marks={marks} onChoose={conversations.chooseMark} />
        )}
      </div>
      {item.aiAssisted && <p className="text-sm">{t("work.aiAssisted")}</p>}
      {item.submittedAt && (
        <Sharing workItemId={item.id} work={{ type: "workpaper", title, content, note: "" }} />
      )}
    </ItemFrame>
  );
}
