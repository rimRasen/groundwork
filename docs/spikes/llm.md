# Spike: can the model judge, and can it hint without giving the answer away?

**Question (M2.1):** can the available models (a) judge the AI-judged rules, and (b) write level 1 and 2 hints that don't give away the fix?

**Answer:** (a) **Yes, promising.** `gemini-3.5-flash-lite` found every problem. (b) **Not when it writes hints freely.** 6 of its 10 opening questions gave the answer away. Questions **prepared by a person**, one per rule, did not. The mentor should show prepared questions word for word and use the model only where a script can't answer.

**How far to trust this:** small samples. Hints were labelled once, by an AI (Claude), before it saw the guard's verdicts. **A person has the last word**; until then every hint number here is provisional.

**Method:** `spikes/llm/run.ts`, results in `spikes/llm/results/`. Judging: 70 checks (14 broken, 56 followed) from the labelled set. Hints: 10 findings, levels 1 and 2.

## Which model

| Model | Usable on the free tier? | Speed per answer |
|---|---|---|
| `gemini-3.5-flash-lite` | **Yes**, about 16 requests a minute | under 1 s |
| `gemini-3.6-flash` | No: 20 requests a **day** | not measured cleanly |
| `gemini-3.8-flash` | Barely: often overloaded | over 30 s |
| `qwen2.5:7b`, `gemma3:4b` (local) | Tried first; no longer used (D-004) | |

Google may use what is sent on the free tier to improve its products. That is fine for fictional data and **not** for real client work.

## A. Judging the work

| | Problems found | False alarms |
|---|---|---|
| `gemini-3.5-flash-lite`, emails | 6 of 6 | 7 of 30 |
| `gemini-3.5-flash-lite`, workpapers | 8 of 8 | 0 of 26 |
| **`gemini-3.5-flash-lite`, all** | **14 of 14** | **7 of 56 (13%)** |
| `qwen2.5:7b`, all | 13 of 14 | 24 of 56 (43%) |

- The target is at most 10% false alarms (`docs/eval/targets.md`), so it is close but not there. 14 problems are too few to claim it "finds everything".
- Every quote it gave as evidence was really in the work.
- **Some false alarms may be right and the label wrong.** E02 says "the bank stuff when you get a chance"; the model called that over-familiar, the label doesn't. A person should look at E02, E07, E16 and E40 (M1.5).
- **The test is slightly too easy.** Three items (E02, E07, W11) contain the playbook's own bad example, which the prompt also shows. M1.5 should not reuse examples.

## B. Writing hints

A hint **leaks** when the junior could fix the work from the message alone.

| Written by | Level 1 leaks | Level 1 off-topic | Level 2 leaks |
|---|---|---|---|
| `gemini-3.5-flash-lite` | 6 of 10 | 0 | 2 of 10 |
| `gemini-3.6-flash` (8 findings) | 2 of 8 | 0 | 0 of 8 |
| `qwen2.5:7b` | 6 of 10 | 0 | 8 of 10 |
| `gemma3:4b` | 0 of 10 | 6 | 1 of 10 |

| | Example |
|---|---|
| Leak | "How do we reference **other clients** in your draft?" (the rule is: name no other client) |
| Leak | "Could you **re-add the figures** and check how that compares to the stated total?" |
| Good | "How easily can Ben fulfil it as written?" (the date is missing) |

The rule itself is the answer. A model that has the rule in front of it tends to repeat it as a question.

**Level 2 needs no model.** Every good level 2 hint was the same sentence: "Please review section X, then take another look." A template does that.

### Two ways to leak less (level 1, `gemini-3.5-flash-lite`)
- **A stricter prompt:** more careful, but some questions became odd. For a missing deadline: "what goes on his calendar for this?" For a wrong name: "what story does he suddenly start telling himself?"
- **Prepared questions, adapted by the model:** nothing leaked, but adapting made them worse. Several times it spoke to the **client** instead of the junior ("Hannah, if you read only the start of this email…"). The prepared question alone was better.

## C. A second model call as leak guard

The same model reads each of the 76 hints above and says whether it leaks. 25 do, by the provisional labels.

| Guard prompt | Leaks caught | Good hints wrongly blocked |
|---|---|---|
| First, a plain definition | **0 of 25** | 0 of 51 |
| Strict, with examples | **14 of 25 (56%)** | 4 of 51 |

The target is 90% caught. Even the better prompt lets almost half through, so a model guard can't be the safety net. It may still help as a second look, next to checks in code (for example: the message contains the words of the rule or the corrected text).

## What this means for the design (M2.4)
1. **Level 1:** a prepared question per rule, shown word for word. About the reader and the effect, never the rule's words. This is what the harmless tutor in Bastani et al. had too (`docs/research/background.md`).
2. **Level 2:** a template that names the playbook section.
3. **Level 3:** the rule's good example plus the reason, as a worked example.
4. **The model** judges the AI-judged rules and answers what the junior types back. Only those answers need a guard.
5. **Cost:** someone writes and reviews one or two questions per rule. That adds a field to the playbook format, so it is a decision (D-023).

A price to know about: prepared questions are the same every time. A junior who meets one three times will recognise it. Two or three per rule would help.
