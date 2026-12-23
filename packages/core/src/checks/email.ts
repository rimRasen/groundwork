/** Deterministic email checks. Each returns the problems it finds. */
import type { CheckFunction } from "../playbook/index.js";
import { CHECK_PARAMS } from "../playbook/params.js";
import { normalizeWhitespace } from "../text.js";
import { findInEmail, findSpans, phrases, problemAt } from "./find.js";
import type { EmailCheck } from "./types.js";

/** "Please find attached", "I have enclosed", "see the attachment". Not "the terms attached
 * to your loan agreement", and not "any attachments" in the confidentiality notice. */
export const PROMISES_ATTACHMENT =
  /\b(?:attached|enclosed)\b(?!\s+to\b(?!\s+this\s+(?:e-?mail|message)\b))|\b(?:attaching|enclosing)\b|\b(?:see|in|find)\s+(?:the\s+)?(?:attachments?|enclosures?)\b/gi;

const subjectMatches: EmailCheck = ({ content: { subject } }, params, location) => {
  const { pattern } = CHECK_PARAMS.subject_matches.parse(params);
  if (new RegExp(pattern, "u").test(subject)) return [];
  if (subject === "") return [{ location }];
  return [problemAt(subject, { start: 0, end: subject.length }, location)];
};

const hasAttachments: EmailCheck = ({ content: { body, attachments } }, _params, location) =>
  attachments.length > 0
    ? []
    : findSpans(body, [PROMISES_ATTACHMENT]).map((span) => problemAt(body, span, location));

/** A run of digits with the usual separators. */
const PHONE = /\+?\d[\d\s().-]*\d/g;
const PHONE_DIGITS = 9;

/**
 * Reads the signature from the last mention of the sender's name. The role can't be looked
 * up, so any other words between the name and the firm or phone number count as the role.
 */
const signatureBlockComplete: EmailCheck = ({ content, context }, params, location) => {
  const { firm_name, require } = CHECK_PARAMS.signature_block_complete.parse(params);
  const { body } = content;
  const name = findSpans(body, phrases([context.sender])).at(-1);
  if (!name) return [{ location }];

  const rest = body.slice(name.end);
  const firm = findSpans(rest, phrases([firm_name]))[0];
  const phone = [...rest.matchAll(PHONE)]
    .filter((match) => match[0].replace(/\D/g, "").length >= PHONE_DIGITS)
    .map((match) => ({ start: match.index, end: match.index + match[0].length }))[0];

  // The block ends at the first blank line after the last part that was found.
  const lastPart = Math.max(firm?.end ?? 0, phone?.end ?? 0);
  const blank = rest.slice(lastPart).search(/\n\s*\n/);
  const block = (blank < 0 ? rest : rest.slice(0, lastPart + blank)).trimEnd();
  const other = [firm, phone]
    .filter((part) => part !== undefined)
    .sort((a, b) => b.start - a.start)
    .reduce((text, part) => text.slice(0, part.start) + text.slice(part.end), block)
    .replace(/\S+@\S+|\b(?:tel|phone|mobile|[tm])\b/gi, "");

  const found = {
    full_name: true,
    firm_name: firm !== undefined,
    phone: phone !== undefined,
    role: /\p{L}{2}/u.test(other),
  };
  if (require.every((part) => found[part])) return [];
  return [problemAt(body, { start: name.start, end: name.end + block.length }, location)];
};

/** The body contains a text word for word. Line breaks don't matter. */
const bodyContainsText: EmailCheck = ({ content }, params, location) => {
  const { text } = CHECK_PARAMS.body_contains_text.parse(params);
  return normalizeWhitespace(content.body).includes(normalizeWhitespace(text))
    ? []
    : [{ location }];
};

const endsWithText: EmailCheck = ({ content: { body } }, params, location) => {
  const { text } = CHECK_PARAMS.ends_with_text.parse(params);
  if (normalizeWhitespace(body).endsWith(normalizeWhitespace(text))) return [];
  // The text may be there, but in the wrong place.
  const misplaced = findSpans(body, phrases([text])).at(-1);
  return [misplaced ? problemAt(body, misplaced, location) : { location }];
};

/** A client described but not named. A model could catch more wordings; these are the
 * plain ones ("another bakery we audit", "one of our other clients"). */
const UNNAMED_CLIENT = [
  /(?<!\byour\s+)\b(?:another|a different)\s+(?:\w+\s+)?client\b(?!\s+of\s+yours\b)/gi,
  /(?<!\byour\s+)\bother\s+(?:\w+\s+)?clients\b(?!\s+of\s+yours\b)/gi,
  /\b(?:another|a different)\s+(?:\w+\s+){1,3}?(?:(?:that|which|who)\s+)?we\s+(?:also\s+)?(?:audit|act\s+for)\b/gi,
];

const mentionsOtherClient: EmailCheck = (work, params, location) => {
  const { client_names } = CHECK_PARAMS.mentions_other_client.parse(params);
  const recipient = work.context.recipientClient?.toLowerCase() ?? "";
  // The register has the legal name ("Tidewater Bakeries Ltd"), the playbook the short one.
  const others = client_names.filter((name) => !recipient.includes(name.toLowerCase()));
  return findInEmail(work, [...phrases(others), ...UNNAMED_CLIENT], location);
};

const containsInternalMaterial: EmailCheck = (work, params, location) => {
  const { phrases: list, ref_pattern } = CHECK_PARAMS.contains_internal_material.parse(params);
  const references = ref_pattern ? [new RegExp(ref_pattern, "gu")] : [];
  return findInEmail(work, [...phrases(list), ...references], location);
};

/** Pictures only: ©, ® and ™ are ordinary text. */
const EMOJI =
  /\p{Regional_Indicator}{2}|(?![©®™])\p{Extended_Pictographic}(?:\p{Emoji_Modifier}|\u{FE0F}|\u{200D}\p{Extended_Pictographic})*/gu;
const REPEATED_PUNCTUATION = /[!?]{2,}/g;

const containsInformalLanguage: EmailCheck = (work, params, location) => {
  const { terms, emoji, repeated_punctuation } =
    CHECK_PARAMS.contains_informal_language.parse(params);
  const patterns = phrases(terms);
  if (emoji) patterns.push(EMOJI);
  if (repeated_punctuation) patterns.push(REPEATED_PUNCTUATION);
  return findInEmail(work, patterns, location);
};

export const emailChecks: Partial<Record<CheckFunction, EmailCheck>> = {
  subject_matches: subjectMatches,
  has_attachments: hasAttachments,
  signature_block_complete: signatureBlockComplete,
  body_contains_text: bodyContainsText,
  ends_with_text: endsWithText,
  mentions_other_client: mentionsOtherClient,
  contains_internal_material: containsInternalMaterial,
  contains_informal_language: containsInformalLanguage,
};
