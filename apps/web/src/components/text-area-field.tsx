/** A labelled box for longer text. Its hint and error are tied to it, like in `TextField`. */
import { type ComponentProps, useId } from "react";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

type Props = ComponentProps<typeof Textarea> & {
  label: string;
  hint?: string;
  error?: string | undefined;
};

export function TextAreaField({ label, hint, error, ...input }: Props) {
  const id = useId();
  const about = [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(" ");
  return (
    <div className="grid gap-2">
      <Label htmlFor={id}>{label}</Label>
      <Textarea
        id={id}
        {...input}
        {...(about ? { "aria-describedby": about } : {})}
        {...(error ? { "aria-invalid": true } : {})}
      />
      {hint && (
        <p id={`${id}-hint`} className="text-sm text-muted-foreground">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
