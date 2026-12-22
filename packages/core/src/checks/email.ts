/** Deterministic email checks. Each returns the problems it finds. */
import { normalizeWhitespace } from "../text.js";
import type { EmailCheck } from "./types.js";

/** The body contains a text word for word. Line breaks don't matter. */
export const bodyContainsText: EmailCheck = ({ content }, params, location) => {
  const text = normalizeWhitespace(String(params.text));
  return normalizeWhitespace(content.body).includes(text) ? [] : [{ location }];
};
