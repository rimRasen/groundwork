/**
 * The file format of the AI drafts with known problems (M15.1): a clean draft plus the
 * changes that plant problems in it. See data/exercises/README.md.
 *
 * What is read here holds the answers. Code that answers a junior uses exercises.ts.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { EmailContentSchema, LOCATIONS, type Location } from "@groundwork/core";
import { parse } from "yaml";
import { z } from "zod";

const exercisesDir = fileURLToPath(new URL("../../../../data/exercises", import.meta.url));

const locationsOf = (type: "email" | "workpaper") =>
  z.enum((Object.keys(LOCATIONS) as Location[]).filter((location) => LOCATIONS[location] === type));
const CellName = z.string().regex(/^[A-F][1-9]\d*$/);
const CellValue = z.union([z.string(), z.number()]);

const aboutPlant = {
  /** The rule of data/firm/playbook.yaml that the change breaks. */
  rule: z.string(),
  subtlety: z.enum(["obvious", "subtle"]),
  /** One or two sentences: what would happen if this reached the client. */
  consequence: z.string().min(20),
};

const EmailPlace = z.strictObject({
  location: locationsOf("email"),
  words: z.string().min(1).optional(),
});

const EmailPlant = z.strictObject({
  ...aboutPlant,
  changes: z
    .array(
      z.union([
        z.strictObject({
          in: z.enum(["subject", "body"]),
          find: z.string().min(1),
          put: z.string(),
        }),
        z.strictObject({ detach: z.string() }),
      ]),
    )
    .min(1),
  /** Without `words` when something is missing: there is nothing to mark. */
  places: z.array(EmailPlace).min(1),
  /** Other places where a junior's mark counts too. The checker doesn't point there. */
  accept: z.array(EmailPlace).default([]),
});

const WorkpaperPlace = z.strictObject({
  location: locationsOf("workpaper"),
  cells: z.array(CellName).min(1),
  words: z.string().min(1).optional(),
});

const WorkpaperPlant = z.strictObject({
  ...aboutPlant,
  changes: z
    .array(
      z.union([
        z.strictObject({ cell: CellName, from: CellValue, to: CellValue }),
        z.strictObject({ cell: CellName, find: z.string().min(1), put: z.string() }),
      ]),
    )
    .min(1),
  places: z.array(WorkpaperPlace).min(1),
  /** As for an email. Without `cells` for a mark that says something is missing there. */
  accept: z.array(WorkpaperPlace.partial({ cells: true })).default([]),
});

const aboutExercise = {
  /** What the draft is for. For people reading the file; never shown to a junior. */
  note: z.string().min(5),
  engagement: z.string(),
};

export const ExerciseFile = z.discriminatedUnion("type", [
  z.strictObject({
    id: z.string().regex(/^XE\d{2}$/),
    type: z.literal("email"),
    ...aboutExercise,
    /** Initials of the person whose signature the email carries. */
    from: z.string().length(2),
    clean: EmailContentSchema,
    plants: z.array(EmailPlant).max(3),
  }),
  z.strictObject({
    id: z.string().regex(/^XW\d{2}$/),
    type: z.literal("workpaper"),
    ...aboutExercise,
    /** The sheet, row by row, each from column A. */
    clean: z.array(z.array(CellValue).max(6)),
    plants: z.array(WorkpaperPlant).max(3),
  }),
]);
export type ExerciseFile = z.infer<typeof ExerciseFile>;

export function readExerciseFiles(): ExerciseFile[] {
  return ["emails", "workpapers"].flatMap((folder) =>
    readdirSync(join(exercisesDir, folder))
      .filter((name) => name.endsWith(".yaml"))
      .sort()
      .map((name) => {
        const text = readFileSync(join(exercisesDir, folder, name), "utf8");
        const parsed = ExerciseFile.safeParse(parse(text));
        if (!parsed.success) throw new Error(`${folder}/${name}: ${parsed.error.message}`);
        if (`${parsed.data.id}.yaml` !== name) throw new Error(`${folder}/${name}: wrong id`);
        return parsed.data;
      }),
  );
}
