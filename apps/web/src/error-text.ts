/** Turns the API's error codes into text. A code without its own text gets a general one. */
import type { TFunction } from "i18next";
import { ApiError } from "./api";
import en from "./locales/en.json";

type KnownCode = keyof typeof en.errors;

export function errorText(t: TFunction, error: unknown): string {
  const code = error instanceof ApiError && Object.hasOwn(en.errors, error.code) ? error.code : "";
  const references = error instanceof ApiError ? error.references : undefined;
  return t(`errors.${(code || "internal_error") as KnownCode}`, { ...references });
}
