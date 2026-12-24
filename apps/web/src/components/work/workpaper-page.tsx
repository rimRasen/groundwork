/** One workpaper: the uploaded sheet to read, and a button to upload it again. */
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ApiError } from "@/api";
import { listOf } from "@/dates";
import { ItemFrame } from "./item-frame";
import { markedCells } from "./marked-cells";
import { Sheet } from "./sheet";
import { NewVersion } from "./upload-workpaper";
import { useCheck } from "./use-check";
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
}: {
  item: WorkpaperItem;
  content: WorkpaperContent;
}) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  // An object, so that a second new version is news again.
  const [replaced, setReplaced] = useState<object>();
  const sheet = useRef<HTMLDivElement>(null);
  const notice = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (replaced) notice.current?.focus();
  }, [replaced]);
  const { queryKey } = workItemQuery(item.id);
  const readAgain = () => queryClient.refetchQueries({ queryKey });
  async function onDone() {
    await readAgain();
    setReplaced({});
  }
  const check = useCheck({
    item,
    // The stored sheet is checked, so it has to be the one on the page.
    prepare: async () => {
      if (isLocked(item.state)) return;
      const stored = await readItem(item.id);
      if (stored.updatedAt === item.updatedAt) return;
      queryClient.setQueryData(queryKey, stored);
      throw new ApiError("changed_elsewhere");
    },
    onChecked: readAgain,
  });
  // A new version is another sheet: nobody checked it yet, so nothing in it is marked.
  const isOld = item.state === "draft" || check.view?.revision !== item.revision;
  const marks = check.view && !isOld ? markedCells(check.view.findings, content) : [];
  const places = marks.map(({ kind, cells }) => ({
    key: [kind, ...cells].join(),
    name: t("work.check.places.cells", { count: cells.length, cells: listOf(cells) }),
    unsure: kind === "question",
    goTo: () => sheet.current?.querySelector<HTMLElement>(`[data-cell="${cells[0]}"]`)?.focus(),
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
      check={check}
      places={places}
      actions={<NewVersion id={item.id} onDone={() => void onDone()} />}
    >
      {replaced && (
        <p ref={notice} tabIndex={-1} className="text-sm outline-none">
          {t("work.newVersion.done")}
        </p>
      )}
      {!isLocked(item.state) && (
        <p className="text-sm text-muted-foreground">{t("work.sheet.readOnly")}</p>
      )}
      <div ref={sheet} className="min-w-0">
        <Sheet content={content} marks={marks} />
      </div>
      {item.aiAssisted && <p className="text-sm">{t("work.aiAssisted")}</p>}
    </ItemFrame>
  );
}
