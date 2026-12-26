/** A short text with a heading, that screen readers can jump to by its name. */
import { type ReactNode, useId } from "react";

export function Note({ title, children }: { title: string; children: ReactNode }) {
  const id = useId();
  return (
    <section
      aria-labelledby={id}
      className="grid max-w-3xl grid-cols-1 gap-2 text-sm print:block print:space-y-2"
    >
      <h2 id={id} className="text-lg font-semibold">
        {title}
      </h2>
      {children}
    </section>
  );
}
