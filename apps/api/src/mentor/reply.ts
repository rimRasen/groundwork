/**
 * The mentor's answer to what the junior types (docs/design/mentor-policy.md, "When the
 * junior types back"). The model says what kind of answer it is and drafts a reply; code
 * decides what happens. Only a right idea and a wrong answer show the model's words. The
 * other kinds have a fixed result, so nothing typed into the box can change it.
 */
import { z } from "zod";
import type { AiClient } from "../ai/client.js";
import { CassetteMissingError } from "../ai/record-replay.js";
import { leakGuard } from "./guard.js";
import { hint, type Level, nextLevel, type Topic } from "./hints.js";
import { namePlaces, sentences } from "./place.js";
import { INSTRUCTIONS, replyPrompt } from "./prompt.js";
import type { Section } from "./section.js";
import { replies as words } from "./words.js";

export const AnswerKind = z.enum([
  "right_idea",
  "wrong",
  "doesnt_know",
  "asks_for_answer",
  "off_topic",
  "instructions",
]);
export type AnswerKind = z.infer<typeof AnswerKind>;
const Answer = z.object({ kind: AnswerKind, reply: z.string() });

export type ReplyInput = Topic & {
  /** The level shown now. At level 3 the conversation is closed. */
  level: 0 | 1 | 2;
  /** Earlier messages, oldest first, without what the junior typed now. */
  conversation: { author: "mentor" | "junior"; text: string }[];
  typed: string;
};

export type Reply = {
  /** Null when the model couldn't answer. */
  kind: AnswerKind | null;
  /** The level after this reply: higher when it shows the next hint. */
  level: Level;
  text: string;
  source: "generated" | "template";
  section?: Section;
  /** Why there is no answer from the model, for the log. Never contains anyone's text. */
  failure?: string;
};

/** Says whether a generated reply may be shown. A refused one becomes the kind's template. */
export type ReplyGuard = (
  reply: string,
  input: ReplyInput,
  kind: AnswerKind,
  signal?: AbortSignal,
) => boolean | Promise<boolean>;

const MOST_SENTENCES = 2;
const MOST_CHARACTERS = 240;

export async function replyToJunior(
  ai: AiClient,
  input: ReplyInput,
  guard: ReplyGuard = leakGuard(ai),
  /** Ends the wait for the model, retries and the guard's opinion included. */
  signal?: AbortSignal,
): Promise<Reply> {
  let answer: z.infer<typeof Answer>;
  try {
    const { output } = await ai.generate({
      purpose: "mentor.reply",
      instructions: INSTRUCTIONS,
      prompt: replyPrompt(input),
      schema: Answer,
      temperature: 0,
      maxOutputTokens: 2000,
      signal,
    });
    answer = output;
  } catch (error) {
    // A test without its recording must fail, not pass with a template.
    if (error instanceof CassetteMissingError) throw error;
    const failure = error instanceof Error ? error.name : "unknown";
    return { ...noAnswer(input), failure };
  }

  const { kind } = answer;
  switch (kind) {
    case "right_idea":
    case "wrong": {
      const text = answer.reply.trim();
      if (isShort(text) && (await guard(text, input, kind, signal))) {
        return { kind, level: input.level, text, source: "generated" };
      }
      const confirm = input.unsure ? words.rightIdeaUnsure : words.rightIdea;
      const instead = kind === "right_idea" ? confirm : `${words.wrong} ${offer(input)}`;
      return { ...template(input, instead), kind };
    }
    case "doesnt_know":
      // An uncertain finding has its own opening, and two would be one too many.
      return { ...show(nextLevel(input.level, input.rule), input, !input.unsure), kind };
    case "asks_for_answer":
      return { ...show(3, input), kind };
    case "off_topic":
    case "instructions": {
      const back = words.offTopic[input.work.type](namePlaces(input.places, input.work));
      return { ...template(input, back), kind };
    }
  }
}

/** When the model can't answer: the offer of the next step. */
export const noAnswer = (input: ReplyInput): Reply => ({
  ...template(input, `${words.cannotAnswer} ${offer(input)}`),
  kind: null,
});

const offer = ({ level, rule }: ReplyInput) => words.offer[nextLevel(level, rule)];

const template = ({ level }: ReplyInput, text: string) =>
  ({ level, text, source: "template" }) as const;

function show(level: 1 | 2 | 3, input: ReplyInput, reassure = false) {
  // Level 1 is only next when the rule has a question, so there is always a hint.
  const { text, ...next } = hint(level, input) ?? hint(2, input);
  return {
    ...next,
    text: reassure ? `${words.doesntKnow} ${text}` : text,
    source: "template",
  } as const;
}

const isShort = (text: string) =>
  text !== "" &&
  !text.includes("\n") &&
  text.length <= MOST_CHARACTERS &&
  sentences(text).length <= MOST_SENTENCES;
