/**
 * For tests: a workpaper in a layout of a firm's own, as the reader makes it from the cells
 * (M17.6). The words of data/second-firm, on a smaller sheet with a text over two rows.
 */
import {
  readSheetWith,
  type SheetCell,
  type SheetLayout,
  SheetWordsSchema,
  storedSheet,
  type WorkpaperContent,
} from "@groundwork/core";

export const OTHER_WORDS = SheetWordsSchema.parse({
  parts: {
    ...{ client: "Client", title: "Account", reference: "W/P", period_end: "As of" },
    ...{ conclusion: "Result", objective: "Purpose", totals: "Total", trial_balance: "Per G/L" },
    ...{ preparer: "Prepared", reviewer: "Detail review" },
  },
  columns: {
    ...{ tick: "Mark", description: "Item", source: "Support", per_audit: "Per support" },
    ...{ per_client: "Per books", difference: "Adjustment needed" },
  },
  others: {
    parts: { sample_size: "Sample size" },
    signoffs: { partner_review: "Partner review" },
    columns: { follow_up: "Follow-up" },
  },
  difference_is: "per_audit - per_client",
  dates: "month/day/year",
});

export const OTHER_CELLS: SheetCell[][] = [
  ["Tessmer Quayle PLLC · Testwork"],
  ["Client", "Brindlecove Outfitters", null, null, null, "W/P", 2300.1],
  ["Account", "Inventory", null, null, null, "As of", "12/31/2026"],
  [],
  ["Purpose", "Inventory exists (E).", null, null, null, "Sample size", 5],
  [],
  ["Mark", "Item", "Support", "Per support", "Per books", "Adjustment needed", "Follow-up"],
  ["WP", "Tents", "2300.2", 92000, 92500, -500, "Counted again."],
  ["✓", "Backpacks", null, 61800, 61800, 0],
  ["F", "Total", null, 153800, 154300, -500],
  ["GL", "Per G/L", "1000.1", null, 154300],
  [],
  ["Prepared", "NKR", "01/20/2027"],
  ["Detail review"],
  ["Partner review"],
  [],
  ["Result"],
  ["Inventory of $154,300 exists."],
  ["One count differed."],
];

export function otherSheet(cells = OTHER_CELLS): WorkpaperContent & { layout: SheetLayout } {
  const reading = readSheetWith(cells, OTHER_WORDS, []);
  if (reading.answer.answer !== "read") throw new Error(JSON.stringify(reading.answer));
  const content = storedSheet(cells, reading, "Testwork");
  if (!content?.layout) throw new Error("this is our template");
  return { ...content, layout: content.layout };
}
