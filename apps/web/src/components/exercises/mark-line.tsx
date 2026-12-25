/** The number that a place also has in the draft, and the place's name. */
export function MarkLine({ number, name }: { number: number; name: string }) {
  return (
    <p className="flex items-start gap-2 font-medium">
      <span className="shrink-0 rounded-full border px-1.5 text-xs leading-5">{number}</span>
      <span className="line-clamp-3 min-w-0 wrap-anywhere">{name}</span>
    </p>
  );
}
