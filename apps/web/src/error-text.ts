/** Turns the API's error codes into text. A code without its own text gets a general one. */
import type { TFunction } from "i18next";
import { ApiError } from "./api";
import en from "./locales/en.json";

type KnownCode = keyof typeof en.errors;

export function errorText(t: TFunction, error: unknown): string {
  if (error instanceof ApiError && error.code === "sheet_unreadable") {
    const why = Object.hasOwn(en.work.file.unreadable, error.why ?? "") ? error.why : "no_table";
    return t(`work.file.unreadable.${why as keyof typeof en.work.file.unreadable}`);
  }
  const code = error instanceof ApiError && Object.hasOwn(en.errors, error.code) ? error.code : "";
  const references = error instanceof ApiError ? error.references : undefined;
  return t(`errors.${(code || "internal_error") as KnownCode}`, { ...references });
}
