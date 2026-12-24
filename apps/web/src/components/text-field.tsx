/** A labelled input. Its error is tied to the input, so screen readers read both. */
import { type ComponentProps, type ReactNode, useId } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type Props = ComponentProps<typeof Input> & {
  label: string;
  error?: string | undefined;
  /** Puts something around the input itself, such as marks behind it. */
  around?: (input: ReactNode) => ReactNode;
};

export function TextField({ label, error, around = (input) => input, ...input }: Props) {
  const id = useId();
  return (
    <div className="grid gap-2">
      <Label htmlFor={id}>{label}</Label>
      {around(
        <Input
          id={id}
          {...input}
          {...(error ? { "aria-invalid": true, "aria-describedby": `${id}-error` } : {})}
        />,
      )}
      {error && (
        <p id={`${id}-error`} className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
