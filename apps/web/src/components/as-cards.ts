/**
 * Classes for a table with many columns. Where they don't fit side by side, each row is a card
 * and each cell a line with its heading (`data-label`) in front, so nothing is out of sight to
 * the right. It stays one table, also for screen readers.
 */
export const AS_CARDS = {
  table: "max-lg:block",
  header: "max-lg:sr-only",
  body: "max-lg:grid max-lg:gap-3 sm:max-lg:grid-cols-2 max-lg:[&_tr:last-child]:border",
  row: "max-lg:grid max-lg:content-start max-lg:gap-2 max-lg:rounded-lg max-lg:border max-lg:p-3",
  title: "max-lg:h-auto max-lg:p-0 max-lg:text-base max-lg:whitespace-normal max-lg:wrap-anywhere",
  cell: "max-lg:flex max-lg:justify-between max-lg:gap-4 max-lg:p-0 max-lg:whitespace-normal max-lg:text-right max-lg:wrap-anywhere max-lg:before:shrink-0 max-lg:before:text-left max-lg:before:text-muted-foreground max-lg:before:content-[attr(data-label)]",
  /** For a cell of buttons, which needs no heading. */
  buttons: "max-lg:p-0 max-lg:pt-1 max-lg:whitespace-normal",
};
