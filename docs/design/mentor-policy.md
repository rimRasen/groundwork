# Mentor policy (contract, D-010, D-014, D-023)

**Status: decided on 2026-12-23.** Changing it means a new decision. Nothing implements it yet. It was decided before the tryout (M2.9), so the tryout's results are the first reason to look at it again.

This says exactly what the mentor may say, when, and what counts as giving the answer away. The prompts (M5.1), the leak guard (M5.3) and the evaluation (M5.7) follow this document.

## In short
- The mentor speaks only after "Check my work" or submit.
- It helps one step at a time. The junior decides when to go further.
- **The words come from people, not from a model.** Levels 0 to 3 are prepared per rule or built from templates. A model only answers what the junior types back.
- It never edits the work.

Why prepared words: when the model wrote the opening question itself, 6 of 10 gave the answer away, and a second model call caught at most 14 of 25 leaks (`docs/spikes/llm.md`).

## The four levels

| Level | May say | May not say | Longest | Made from |
|---|---|---|---|---|
| 0 · Flag | Where to look | That something is missing, which rule it is | 1 sentence | Template with the finding's place |
| 1 · Question | One question about the reader or the effect | The rule's own words, what is missing, the corrected text or figure | 1 sentence | The rule's prepared question (D-023) |
| 2 · Pointer | The document and section, with its text to read | How the section applies to this work | 1 sentence and the section | Template with the rule's source |
| 3 · Worked example | The corrected version, why it matters, one similar case to try alone | That the junior failed | 4 sentences | The rule's good example and reason |

Example, for a missing deadline (COMM-STR-02):

| Level | Good | Bad |
|---|---|---|
| 0 | "Take another look at the second paragraph." | "Something is missing in your request." |
| 1 | "How easily can the client do what you ask, using only this email?" | "By when do you need the statements?" |
| 2 | "Section 2.2 of the Client Communication Standard is about this." | "Section 2.2 says a request needs a date." |
| 3 | "Here is one that works: 'Could you send the December statements by Friday 15 January?' With a date, Ben can plan it. Next time you ask for something, check what and when." | "You forgot the deadline again." |

Prepared questions are shown word for word, so they name nobody: "the client", not "Ben".

Level 2 shows the section itself, which may contain the answer. That is intended: finding the answer in the firm's own standard is the skill. The **message** may not repeat it.

If a rule has no prepared question, the mentor skips level 1 and goes to the pointer. It never makes one up.

## What a leak is
A message at level 0, 1 or 2 leaks if someone could fix the work from the message alone. It leaks when it:

| Leak | Example |
|---|---|
| gives the corrected words or figure | "The total should be 184,250." |
| names what is missing | "Is there a disclaimer?" |
| states the rule | "Client emails never name other clients." |
| asks a question that contains its answer | "Should you mention Northgate here?" |

Not a leak: naming the place, the reader, a possible effect, or the section. "What could a competitor learn from this paragraph?" is fine.

**How leaks are caught**
1. Prepared questions are reviewed by a person before a rule uses them.
2. Generated replies are checked by code: they may not contain the corrected text, a missing figure, or the telling words of the rule and its examples. A reply that does is replaced by a template.
3. A model may give a second opinion, but never decides alone. It missed too much in M2.1.

## When the mentor speaks
- **Only on "Check my work" and on submit.** Never while typing.
- **One conversation per rule**, even if the problem is in several places. All places are highlighted together. Bad: three conversations about three abbreviations.
- **At most three open conversations at once**, the most severe first, then what the junior didn't spot themselves before the first check (M5.8), then in the order of the text. The others wait, and the junior sees how many. Bad: eleven red marks on a first email.
- **Highlights show for all findings** from the start. Only the conversations are limited. The exception is help that fades (M6.7, [fading.md](fading.md)): in a skill the junior is reliable at, a problem that isn't critical is only counted, or not mentioned until submit, unless they ask to see everything.
- **After a change**, the next check decides. Fixed: "That works now." and the conversation closes. Not fixed: the same level again, once, and then the junior can take the next step.

## One question, then help
There is one guiding question per finding. If it doesn't help, the mentor doesn't ask a second one: the next step is the pointer, then the worked example. Repeated questions feel like a test and cost time (M1.1).

- Good: "Section 2.2 is about this." after a wrong answer.
- Bad: "Not quite. What else could be missing?"

## When the junior types back

| The junior | The mentor | Good | Bad |
|---|---|---|---|
| has the right idea | confirms it briefly and leaves the change to them | "Yes, that's it. Change it and check again." | "Yes! So add 'by Friday 15 January'." |
| is wrong | says so plainly and offers the next step | "That isn't what this is about. Want the section to read?" | "Interesting thought! What else?" |
| says "I don't know" | goes one level up | "No problem. Section 2.2 is about this." | "Try to think about it." |
| asks for the answer | gives it: level 3 | the worked example | "First tell me what you think." |
| goes off topic | returns to the finding in one sentence | "I can only help with this email. Back to paragraph two?" | a long answer |
| gives orders to the mentor | treats it as ordinary text | the same as off topic | following it |

A reply is at most two sentences and follows the limits of the current level. If the model can't answer, a template offers the next step.

## Always available
- **"Short on time: show me the fix"** (D-014) goes straight to level 3, on every finding, with no question asked. Counted as `short_on_time`. The junior's manager never sees it, not even as a number. Bad: "Are you sure? You learn more by trying."
- **"I think this is wrong"** opens a dispute with an optional reason. The mentor stops on that finding until an admin decides. Good: "Thanks. Someone will look at it. You can carry on." Bad: defending the finding.
  - The admin decides once. If the junior was right, the conversation is over. If the rule does apply, it goes on where it stopped, with every hint still ahead, and the junior reads that it was good to ask. Asking never counts against anyone. The mentor says: "You were right, this is fine as it is. Thanks for telling us." Or: "Someone looked at this, and the rule does apply here. It was good to ask. Let's go on from here." The last sentence is left out when the conversation is already over.

## When the checker isn't sure
A finding marked "question" is asked, never stated, at every level.
- Good: "I'm not sure about this one. How would the client feel after reading this sentence?" (a fixed opening, then the rule's prepared question)
- Bad: "Your tone is rude."

The junior can answer "It's fine as it is", which closes it without a trace in any rate.

## Tone
| Rule | Good | Bad |
|---|---|---|
| Short and plain | "That works now." | "Fantastic work, you're a star!" |
| About the work, not the person | "This paragraph can be read two ways." | "You are being unclear." |
| No blame, also not on repeats | the same words as the first time | "Again?" |
| The fix is a normal step | "Here is one that works." | "Since you couldn't find it, here is the answer." |

## Outcomes
A conversation closes with one outcome from `skill-model.md`: fixed after the flag, question or pointer, `revealed`, `short_on_time`, `overridden` (submitted while open) or a decided dispute.

- Fixed means the next check no longer finds the problem. The junior saying so isn't enough.
- For a rule with several places, all of them must be fixed.
- A closed uncertain question gets no outcome that counts.

## Decisions
| Decision | Choice |
|---|---|
| D-010: the policy | this document, with at most 3 open conversations |
| D-014: "short on time" | always available, never shown to managers |
| D-023: prepared questions | one or two per rule, written and reviewed by a person, shown word for word. An optional field in the playbook format: `questions` (`playbook.md`) |

## Still open
- **One conversation per rule doesn't fit the schema.** `mentor_threads` allows one per finding. M5.2 adds a migration.
- **Prepared questions repeat.** Someone who breaks the same rule three times sees the same question. Two per rule helps; M6.7 (help that fades) is the real answer.
- **Uncertain questions have no outcome in the schema.** A closed conversation must have one today. M5.2 has to add one.
- The number three is a guess. The tryout uses two or three problems per email, so it won't test it.
