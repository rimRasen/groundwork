/**
 * The AI drafts with known problems, for the app (M15.1). `draftOf` is what a junior may
 * see; `answerOf` is what they are measured against. They are never one object, and an
 * answer refuses to become JSON.
 */
import { type ExerciseFile, readExerciseFiles } from "./file.js";
import { applyPlants, type ExerciseWork, type Plant } from "./plant.js";

/** Its type is not a work item's, so the API refuses a draft where it expects real work. */
export type ExerciseDraft = {
  type: "exercise";
  id: string;
  engagement: string;
  work: ExerciseWork;
};

export class ExerciseAnswer {
  readonly #plants: Plant[];
  constructor(plants: Plant[]) {
    this.#plants = plants;
  }
  /** The planted problems, none if the draft is fine. Only for a junior who has finished. */
  reveal(): Plant[] {
    return this.#plants;
  }
  toJSON(): never {
    throw new Error("An exercise's answer can't be sent as it is: reveal() it on purpose");
  }
}

/** Read once: the files only change with a new version of the app. */
let files: ExerciseFile[] | undefined;
const allFiles = () => {
  files ??= readExerciseFiles();
  return files;
};
const find = (id: string) => allFiles().find((file) => file.id === id);

export const exerciseIds = (): string[] => allFiles().map((file) => file.id);

export function draftOf(id: string): ExerciseDraft | undefined {
  const file = find(id);
  if (!file) return undefined;
  return { type: "exercise", id, engagement: file.engagement, work: applyPlants(file).work };
}

export function answerOf(id: string): ExerciseAnswer | undefined {
  const file = find(id);
  return file && new ExerciseAnswer(applyPlants(file).plants);
}
