/** Says which file is followed, when a version of it came last, and what is wrong now. */
import type { TFunction } from "i18next";
import { type Ref, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { whenChanged } from "@/dates";
import { errorText } from "@/error-text";
import { issueText } from "./file-field";
import type { Following, Trouble } from "./follow-file";

type Props = { following: Following; ref: Ref<HTMLDivElement> };

export function FollowLine({ following, ref }: Props) {
  const { t } = useTranslation();
  const { name, takenAt, trouble, ended } = useSyncExternalStore(
    following.subscribe,
    following.read,
  );
  const when = whenChanged(t, takenAt);
  const isAsking = trouble?.kind === "marks" || trouble?.kind === "other";
  return (
    <div
      ref={ref}
      tabIndex={-1}
      data-follow
      className="grid gap-2 rounded-md border px-3 py-2 text-sm outline-none wrap-anywhere"
    >
      {/* One box for all of it, so that screen readers read out what changes. */}
      <div role="status" className="grid gap-1">
        {ended ? (
          <p>{t(`work.follow.ended.${ended}`, { name })}</p>
        ) : (
          <p>{t("work.follow.on", { name, when })}</p>
        )}
        {trouble && <p className="font-medium">{troubleText(t, trouble, when)}</p>}
      </div>
      {!ended && (
        <div className="flex flex-wrap items-center gap-2">
          {isAsking && (
            <Button size="sm" variant="outline" onClick={() => void following.takeAnyway()}>
              {t(trouble.kind === "marks" ? "work.follow.take" : "work.newVersion.anyway")}
            </Button>
          )}
          <Button
            size="sm"
            variant="outline"
            onClick={(event) => {
              // The button goes away.
              event.currentTarget.closest<HTMLElement>("[data-follow]")?.focus();
              following.end("stopped");
            }}
          >
            {t("work.follow.stop")}
          </Button>
        </div>
      )}
    </div>
  );
}

function troubleText(t: TFunction, trouble: Trouble, when: string): string {
  if (trouble.kind === "other") {
    return t("work.follow.trouble.other", { ...trouble.error.references });
  }
  if (trouble.kind !== "refused") return t(`work.follow.trouble.${trouble.kind}`, { when });
  const { error } = trouble;
  if (error.code === "unreachable") return t("work.follow.trouble.unreachable", { when });
  // One line has room for one place. The next one shows after the next save.
  const [issue] = error.issues;
  const reason = issue ? issueText(t, issue) : (reasonOf(t, error.code) ?? errorText(t, error));
  return t("work.follow.trouble.refused", { reason, when });
}

/** Elsewhere these say to choose the file again, which nobody has to do here. */
function reasonOf(t: TFunction, code: string): string | undefined {
  if (code === "file_too_large" || code === "not_an_xlsx_file") {
    return t(`work.follow.reasons.${code}`);
  }
  return undefined;
}
