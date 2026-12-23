/** A labelled choice from a short list, with the browser's own control. */
import { type ComponentProps, useId } from "react";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";

type Props = ComponentProps<typeof NativeSelect> & {
  label: string;
  name: string;
  options: readonly { value: string; text: string }[];
  error?: string | undefined;
};

export function SelectField({ label, options, error, ...select }: Props) {
  const id = useId();
  return (
    <div className="grid content-start gap-2">
      <Label htmlFor={id}>{label}</Label>
      <NativeSelect
        id={id}
        {...select}
        {...(error ? { "aria-invalid": true, "aria-describedby": `${id}-error` } : {})}
      >
        {options.map(({ value, text }) => (
          <NativeSelectOption key={value} value={value}>
            {text}
          </NativeSelectOption>
        ))}
      </NativeSelect>
      {error && (
        <p id={`${id}-error`} className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
