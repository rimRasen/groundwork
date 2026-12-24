/** Why the text isn't saved, and what the junior can do about it. */
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import type { Autosave } from "./autosave";
import { EmailText } from "./email-text";

type Snapshot = ReturnType<Autosave["read"]>;
export type Trouble = "failed" | "refused" | "signedOut" | "conflict" | "locked" | "gone";

/** What to tell. It stays while a save is tried again, so the message doesn't flicker. */
export function troubleOf({ status, error, draft, saved }: Snapshot): Trouble | undefined {
  if (status === "locked") return draft === saved ? undefined : "locked";
  if (status === "conflict" || status === "gone" || status === "refused") return status;
  if (!error) return undefined;
  return error.code === "not_signed_in" ? "signedOut" : "failed";
}

type Props = { autosave: Autosave; now: Snapshot; onSignIn: () => void; onChosen: () => void };

export function SaveProblem({ autosave, now, onSignIn, onChosen }: Props) {
  const { t } = useTranslation();
  const trouble = troubleOf(now);
  if (!trouble) return null;
  const button = (text: string, onClick: () => void) => (
    <Button variant="outline" size="sm" onClick={onClick}>
      {text}
    </Button>
  );
  /** For the buttons that make this box go away. */
  const choose = (action: () => void) => () => {
    action();
    onChosen();
  };
  const more: Record<Trouble, ReactNode> = {
    failed: (
      <>
        <p>{now.kept ? t("work.save.kept") : t("work.save.notKept")}</p>
        {button(t("work.save.tryNow"), autosave.look)}
      </>
    ),
    refused: null,
    signedOut: (
      <>
        <p>{now.kept ? t("work.save.keptSignIn") : t("work.save.notKept")}</p>
        {button(t("work.save.signIn"), onSignIn)}
      </>
    ),
    conflict: (
      <>
        {now.other && (
          <details className="w-full rounded-md border bg-background p-3 text-foreground">
            <summary className="cursor-pointer">{t("work.save.showOther")}</summary>
            <div className="pt-3">
              <EmailText content={now.other.content} />
            </div>
          </details>
        )}
        <div className="flex flex-wrap gap-2">
          {button(t("work.save.keepMine"), choose(autosave.keepMine))}
          {button(t("work.save.takeOther"), choose(autosave.takeOther))}
        </div>
      </>
    ),
    locked: (
      <>
        <div className="w-full rounded-md border bg-background p-3 text-foreground">
          <EmailText content={now.draft.content} />
        </div>
        {button(t("work.save.discard"), choose(autosave.discard))}
      </>
    ),
    gone: null,
  };
  return (
    <div className="grid justify-items-start gap-2 rounded-md border border-destructive/50 px-3 py-2 text-sm">
      <p role="alert" className="text-destructive">
        {t(`work.save.${trouble}`)}
      </p>
      {more[trouble]}
    </div>
  );
}
