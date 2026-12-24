/** Checkboxes for a form: one alone, or a group with a shared name and error. */
import { type ComponentProps, useId } from "react";
import { Label } from "@/components/ui/label";

type BoxProps = Omit<ComponentProps<"input">, "type" | "id"> & { label: string };

export function CheckField({ label, ...input }: BoxProps) {
  const id = useId();
  return (
    <div className="flex items-start gap-2">
      <input id={id} type="checkbox" className="mt-0.5 size-4 shrink-0" {...input} />
      <Label htmlFor={id} className="leading-snug font-normal">
        {label}
      </Label>
    </div>
  );
}

type GroupProps = {
  label: string;
  name: string;
  options: readonly { value: string; text: string }[];
  chosen: readonly string[];
  error?: string | undefined;
};

export function CheckGroup({ label, name, options, chosen, error }: GroupProps) {
  const id = useId();
  const wrong = error ? { "aria-invalid": true, "aria-describedby": `${id}-error` } : {};
  return (
    <fieldset className="grid gap-2">
      <legend className="mb-2 text-sm font-medium">{label}</legend>
      {options.map(({ value, text }) => (
        <CheckField
          key={value}
          label={text}
          name={name}
          value={value}
          defaultChecked={chosen.includes(value)}
          {...wrong}
        />
      ))}
      {error && (
        <p id={`${id}-error`} className="text-sm text-destructive">
          {error}
        </p>
      )}
    </fieldset>
  );
}
