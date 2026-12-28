/** A short text with a heading, that screen readers can jump to by its name. */
import { type ReactNode, useId } from "react";

type Props = {
  title: string;
  /** For the heading, if a list of the page's parts leads here. */
  id?: string;
  children: ReactNode;
};

export function Note({ title, id: given, children }: Props) {
  const own = useId();
  const id = given ?? own;
  return (
    <section
      aria-labelledby={id}
      className="grid max-w-3xl grid-cols-1 gap-2 text-sm print:block print:space-y-2"
    >
      <h2 id={id} className="scroll-mt-4 text-lg font-semibold outline-none">
        {title}
      </h2>
      {children}
    </section>
  );
}
