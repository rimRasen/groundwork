/** One workpaper: the uploaded sheet to read, and a button to upload it again. */
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ItemFrame } from "./item-frame";
import { Sheet } from "./sheet";
import { NewVersion } from "./upload-workpaper";
import { isLocked, type WorkpaperContent, type WorkpaperItem, workItemQuery } from "./work-items";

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
  async function onDone() {
    await queryClient.refetchQueries({ queryKey: workItemQuery(item.id).queryKey });
    setReplaced({});
  }
  const { reference, title } = content.header;
  const name = [reference, title].filter(Boolean).join(" ") || t("work.untitled.workpaper");
  // Stays after a new version, whose notice gets the focus instead of the heading.
  const [tab] = useState(name);
  return (
    <ItemFrame
      title={name}
      tab={tab}
      item={item}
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
