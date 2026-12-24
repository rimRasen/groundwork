/** One workpaper: the uploaded sheet to read, and a button to upload it again. */
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ApiError } from "@/api";
import { ItemFrame } from "./item-frame";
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
      <Sheet content={content} />
      {item.aiAssisted && <p className="text-sm">{t("work.aiAssisted")}</p>}
    </ItemFrame>
  );
}
