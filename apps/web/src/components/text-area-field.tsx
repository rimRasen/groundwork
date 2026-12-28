/** A labelled box for longer text. Its hint and error are tied to it, like in `TextField`. */
import { type ComponentProps, type ReactNode, useId } from "react";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

type Props = ComponentProps<typeof Textarea> & {
  label: string;
  hint?: string;
  error?: string | undefined;
  /** The label and its hint stand beside the box where there is room. */
  beside?: boolean;
  /** Puts something around the box itself, such as marks behind it. */
  around?: (box: ReactNode) => ReactNode;
};

export function TextAreaField({
  label,
  hint,
  error,
  beside = false,
  around = (box) => box,
  className,
  ...input
}: Props) {
  const id = useId();
  const about = [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(" ");
  return (
    <div
      className={cn(
        "grid gap-2",
        beside && "sm:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)] sm:gap-x-4 sm:gap-y-0.5",
      )}
    >
      <Label htmlFor={id}>{label}</Label>
      {around(
        <Textarea
          id={id}
          {...input}
          className={cn(beside && "sm:col-start-2 sm:row-span-2 sm:row-start-1", className)}
          {...(about ? { "aria-describedby": about } : {})}
          {...(error ? { "aria-invalid": true } : {})}
        />,
      )}
      {hint && (
        <p id={`${id}-hint`} className="text-sm text-muted-foreground">
          {hint}
        </p>
      )}
      {error && (
        <p
          id={`${id}-error`}
          className={cn("text-sm text-destructive", beside && "sm:col-start-2")}
        >
          {error}
        </p>
      )}
    </div>
  );
}
