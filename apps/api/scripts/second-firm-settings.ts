/** The second firm's words.yaml as the app stores a firm's words (M17.5). */
import { type SheetSettings, SheetSettingsSchema } from "@groundwork/core";
import { words } from "./second-firm-workpapers.js";

export function secondFirmSettings(): SheetSettings {
  const { total: totals, ...parts } = words.parts;
  const { follow_up, partner_review, ...others } = words.no_part_today;
  return SheetSettingsSchema.parse({
    words: {
      parts: { ...parts, totals },
      columns: words.columns,
      others: { parts: others, signoffs: { partner_review }, columns: { follow_up } },
      difference_is: words.difference_is,
      dates: words.dates,
    },
    required: words.always_there,
    marks: {
      known: Object.entries(words.marks).map(([symbol, meaning]) => ({ symbol, meaning })),
      exceptions: words.exception_marks,
    },
  });
}
