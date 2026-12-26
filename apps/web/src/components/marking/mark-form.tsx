/** The small form about one marked place: why, and how sure. */
import { useMutation } from "@tanstack/react-query";
import { type FormEvent, type RefObject, useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { SelectField } from "@/components/select-field";
import { TextAreaField } from "@/components/text-area-field";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { errorText } from "@/error-text";
import { type About, CERTAINTIES, type Mark, type PARTS, partName } from "./places";

type Props = {
  /** Where it is. Missing while the part is still to be chosen. */
  name: string | undefined;
  isMissing: boolean;
  /** The parts to choose from when something is missing. */
  parts: readonly (typeof PARTS)["email" | "workpaper"][number][];
  mark: Mark | undefined;
  onClose: () => void;
  onSave: (about: About, location: string | undefined) => Promise<unknown>;
  onRemove: (() => Promise<unknown>) | undefined;
  /** Gets the focus when what had it before is gone, as after removing a mark. */
  fallback: RefObject<HTMLElement | null>;
};

export function MarkForm({
  name,
  isMissing,
  parts,
  mark,
  onClose,
  onSave,
  onRemove,
  fallback,
}: Props) {
  const { t } = useTranslation();
  const [wrong, setWrong] = useState({ reason: false, certainty: false });
  const form = useRef<HTMLFormElement>(null);
  // What had the focus gets it back: the sentence, the cell or the button.
  const [before] = useState(() => document.activeElement as HTMLElement | null);
  const step = useMutation({
    mutationFn: (request: () => Promise<unknown>) => request(),
    onSuccess: onClose,
  });
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (step.isPending) return;
    const data = new FormData(event.currentTarget);
    const reason = String(data.get("reason") ?? "").trim();
    const certainty = CERTAINTIES.find((one) => one === data.get("certainty"));
    const isReason = reason !== "" && reason.length <= 500;
    setWrong({ reason: !isReason, certainty: !certainty });
    if (!isReason || !certainty) {
      const first = isReason ? "[name=certainty]" : "[name=reason]";
      form.current?.querySelector<HTMLElement>(first)?.focus();
      return;
    }
    const part = data.get("part");
    step.mutate(() => onSave({ reason, certainty }, part === null ? undefined : String(part)));
  };
  return (
    <Dialog open onOpenChange={(open) => !open && !step.isPending && onClose()}>
      <DialogContent
        className="max-h-[calc(100dvh-2rem)] overflow-y-auto"
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          const isThere = before?.isConnected && before !== document.body;
          (isThere ? before : fallback.current)?.focus();
        }}
      >
        <DialogHeader>
          <DialogTitle className="leading-snug">
            {t(isMissing ? "marking.form.titleMissing" : "marking.form.title")}
          </DialogTitle>
          <DialogDescription className="line-clamp-4 wrap-anywhere">
            {name ?? t("marking.form.aboutMissing")}
          </DialogDescription>
        </DialogHeader>
        <form ref={form} noValidate onSubmit={submit} className="grid gap-4">
          {parts.length > 0 && (
            <SelectField
              label={t("marking.form.where")}
              name="part"
              options={parts.map(({ location }) => ({
                value: location,
                text: partName(t, location),
              }))}
            />
          )}
          <TextAreaField
            label={t("marking.form.reason")}
            name="reason"
            maxLength={500}
            defaultValue={mark?.reason}
            error={wrong.reason ? t("marking.form.noReason") : undefined}
          />
          <Certainty chosen={mark?.certainty} isWrong={wrong.certainty} />
          {step.error && (
            <p role="alert" className="text-sm text-destructive">
              {errorText(t, step.error)}
            </p>
          )}
          <div className="flex flex-wrap gap-2 sm:flex-row-reverse">
            <Button type="submit" aria-disabled={step.isPending}>
              {t("marking.form.save")}
            </Button>
            <Button type="button" variant="outline" onClick={onClose}>
              {t("actions.cancel")}
            </Button>
            {onRemove && (
              <Button
                type="button"
                variant="ghost"
                className="sm:mr-auto"
                aria-disabled={step.isPending}
                onClick={() => !step.isPending && step.mutate(onRemove)}
              >
                {t("marking.form.remove")}
              </Button>
            )}
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function Certainty({ chosen, isWrong }: { chosen: string | undefined; isWrong: boolean }) {
  const { t } = useTranslation();
  const id = useId();
  return (
    <fieldset
      className="grid gap-2"
      {...(isWrong && { "aria-invalid": true, "aria-describedby": `${id}-error` })}
    >
      <legend className="mb-2 text-sm font-medium">{t("marking.form.sure")}</legend>
      <div className="flex flex-wrap gap-x-5 gap-y-2">
        {CERTAINTIES.map((one) => (
          <Label key={one} className="font-normal">
            <input
              type="radio"
              name="certainty"
              value={one}
              defaultChecked={one === chosen}
              className="size-4"
            />
            {t(`marking.certainty.${one}`)}
          </Label>
        ))}
      </div>
      {isWrong && (
        <p id={`${id}-error`} className="text-sm text-destructive">
          {t("marking.form.noSure")}
        </p>
      )}
    </fieldset>
  );
}
