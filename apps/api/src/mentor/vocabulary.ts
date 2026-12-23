/**
 * Ordinary English for the leak guard (leaks.ts). Nothing here belongs to one rule of the
 * playbook: what a rule gives away is read from the rule itself.
 */

export const words = (text: string): string[] =>
  text
    .toLowerCase()
    .replace(/(?<=\p{L})'(?=\p{L})/gu, "")
    .match(/[\p{L}\p{N}]+/gu) ?? [];

/** Rough on purpose: only words that went through the same function are compared. */
function stem(word: string): string {
  const cut = word.replace(/(?:ations?|ings?|ed|ly|es|s)$/, "");
  const base = cut.length >= 3 ? cut : word;
  return base.length > 3 ? base.replace(/([^aeiou])\1$/, "$1").replace(/[ey]$/, "") : base;
}

/** The different words of a text, without figures and single letters. */
export const stems = (text: string): Set<string> =>
  new Set(
    words(text)
      .filter((word) => word.length > 1 && !/^\p{N}+$/u.test(word))
      .map(stem),
  );

/** Never telling, even when a rule uses them: grammar, and what every reply is made of. */
export const COMMON = stems(`
  a an the this that these those it its itself there here
  i im ive me my we us you youre youve youd youll your yours yourself he she they them their
  and or if so as than then too also just only even still yet
  to of in on at by for from with into onto about
  is isnt are arent was wasnt were be been being am
  do does doesnt dont did didnt done have havent has hasnt had can cant cannot could couldnt
  will wont would wouldnt might may shall should shouldnt
  what which who whom whose how
  no not nothing yes okay well oh sorry thanks thank please
  one ones thing things something anything someone anyone somebody anybody way ways
  very quite really more much most enough bit little
  thats whats lets
  email client text work workpaper paper sheet word words sentence paragraph section standard cell line
  put look looking see say saying read reading write writing go going get getting got give take
  make think know want need tell ask try come help work works working use using
  change check again back over right wrong fine good correct idea answer question example
  exactly
`);

/** What a reply may say without telling anything new, unless the rule is about it: the reader,
 * a possible effect, and small talk about the answer. */
export const ORDINARY = stems(`
  reader reviewer colleague partner manager competitor board outsider stranger people person
  anyone else everyone team somebody audience customer
  feel understand learn react wonder expect remember notice believe decide conclude imagine
  picture open receive forward happen effect impression reaction
  misread misunderstand confuse confused confusing clear unclear stop
  busy new outside
  close closer near almost nearly partly spot spotted track agree sure certain seems sounds
  quite guess thought thinking point mean means matter matters
  ready step hint next worked moment time when where while after before first last now
  own yourself never always every all other another any some both same part place
  line page table marked highlighted
  problem issue easily quickly easy hard
  carry keep leave let find found fix fixed bring start end
`);

/** Says that something isn't there. */
export const MISSING = stems(`
  missing miss lack lacks lacking absent absence forgot forget forgotten omit omitted left
  incomplete empty blank gap without
`);

/** Says what to do. "Change it" is allowed; what to change it into is not. */
export const FIXES: RegExp[] = [
  /\b(?:add|insert|includ|remov|delet|eras|replac|swap|renam|mov|clear|drop|shorten|split|merg)(?:e|es|ed|ing|s|ting|ping)?\b/gi,
  /\b(?:take|leave|cut|cross|strike) (?:\w+ ){0,3}out\b/gi,
  /\b(?:fill|filled|filling) (?:\w+ ){0,2}in\b/gi,
  /\binstead\b/gi,
  /\b(?:start|begin|end|finish|open|close) (?:it |the email )?with\b/gi,
  /\b(?:should|must|ought to|needs? to|has to|have to) (?:\w+ )?(?:be|say|read|have|include|contain|match|agree|equal|show|come|go|start|begin|end|mention|name)\b/gi,
  /\b(?:should|must) (?:you|it|this|that|these|those|the|there|he|she|they)\b/gi,
];

/** Turns down the junior's idea without saying what is right. */
export const DISMISSALS: RegExp[] = [
  /\b(?:isn't|is not|aren't|are not|wasn't|not) (?:really |quite )?(?:the|a|an) (?:real |main )?(?:point|issue|problem|question|reason)(?: here)?\b/gi,
  /\b(?:isn't|is not|aren't|are not|not) (?:really )?(?:what|where) (?:this|it)(?:'s| is) about\b/gi,
  /\b(?:isn't|is not|aren't|are not|not) (?:really )?about\b/gi,
  /\b(?:doesn't|does not|don't|do not|won't) (?:really )?matter(?: here)?\b/gi,
  /\b(?:is|are|looks|look|seems|was) (?:all |just |quite |perfectly )?(?:fine|right|ok|okay|correct|good)(?: as (?:it is|they are))?(?: here)?(?=\s*(?:[.,!]|$))/gi,
];

/** Words for the same thing in emails and workpapers. A rule that uses one of `of` is told by
 * all of them; the words under `also` are too general to start from. */
export const RELATED: { of: string[]; also: string[] }[] = [
  [
    "date dated deadline",
    "when day days timing time due soon late later until week month schedule",
  ],
  ["first begin start starts", "beginning opening top front early earlier late later before"],
  ["name names named", "mention mentions refer reveal identify company"],
  ["attached attach enclosed attachment", "file document upload include"],
  ["sum foot total totals", "add adds column calculate calculation arithmetic count equal"],
  ["difference minus", "subtract subtraction gap discrepancy calculate calculation arithmetic"],
  ["agree agrees agreed reconcile reconciled unreconciled", "match matches compare tie same equal"],
  ["source reference", "where origin document trace evidence support"],
  ["initials signature signed", "sign name"],
  ["assurance opinion conclusion", "promise guarantee certain certainty confirm judge verdict"],
  ["draft unaudited", "preliminary provisional final finished"],
  ["disclaimer notice", "warning caveat statement footer"],
  ["blank empty complete", "missing fill filled gap"],
  ["internal", "inside private ours paperwork"],
  ["courteous polite sarcasm blame", "rude friendly angry impatient annoyed aggressive tone kind"],
  ["informal abbreviations emojis", "casual slang chatty formal style"],
  ["explained explain explains", "reason clarify describe meaning means"],
  ["vague", "unclear general specific precise exact concrete"],
  ["exception exceptions", "difference discrepancy mismatch"],
  ["phone", "number contact call telephone"],
  ["legend", "key glossary symbol"],
  ["objective", "purpose aim goal"],
].map(([of = "", also = ""]) => ({ of: [...stems(of)], also: [...stems(also)] }));
