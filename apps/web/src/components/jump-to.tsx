/** Leads to another part of a long page: brings it into sight, and puts the focus in it. */
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

type Props = { target: () => Element | null; className?: string; children: ReactNode };

export const JumpTo = ({ target, className, children }: Props) => (
  <button
    type="button"
    className={cn(
      "w-fit cursor-pointer rounded-sm text-left text-sm underline underline-offset-4 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50",
      className,
    )}
    onClick={() => {
      const part = target();
      part?.scrollIntoView?.({ block: "start" });
      part?.querySelector<HTMLElement>("button")?.focus({ preventScroll: true });
    }}
  >
    {children}
  </button>
);
