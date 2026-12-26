# Milestones and slices

The whole project as a list of small, self-contained pieces of work.

- A **milestone** is a stage of the project that ends with something you can try.
- A **slice** is one piece of work: one branch, one pull request (and one GitHub issue if you use a board). Take any slice whose `depends` are done.
- **No weeks.** This is a personal, self-paced project (D-008). `depends` give the order; numbers are ids.
- **M0–M10 plus M15.1 and M15.2 are the MVP** (SPEC "Definition of done"). The two M15 slices come **right after the mentor panel (M5.6)**: juniors will work with AI, so checking its work is part of the core (D-025). The rest of M11–M16 comes after the MVP, M15.3 and M15.4 first, the others in any order.
- **Ticked boxes** are done and merged. Tick a slice's boxes in its own pull request.
- Unfamiliar word? See [GLOSSARY.md](GLOSSARY.md).

**Each milestone is its own file.** Slice M4.4 is in `docs/milestones/M4.md`. Read only the slice you need. To see what a milestone holds and what each slice waits for: `grep -hE '^### M|depends:' docs/milestones/M4.md`.

| Milestone | About | Slices |
|---|---|---|
| [M0](milestones/M0.md) | Foundation | 7 |
| [M1](milestones/M1.md) | Ground truth | 5 |
| [M2](milestones/M2.md) | Contracts and the risky spike | 9 |
| [M3](milestones/M3.md) | Core platform | 10 |
| [M4](milestones/M4.md) | Checker | 7 |
| [M5](milestones/M5.md) | Guided coaching | 8 |
| [M6](milestones/M6.md) | Skills and progression | 8 |
| [M7](milestones/M7.md) | Manager side | 7 |
| [M8](milestones/M8.md) | Playbook import and rule health | 4 |
| [M9](milestones/M9.md) | Evaluation | 5 |
| [M10](milestones/M10.md) | Polish and run | 3 |
| [M11](milestones/M11.md) | Coaching inside web email (optional) | 5 |
| [M12](milestones/M12.md) | Coaching inside spreadsheets (optional) | 4 |
| [M13](milestones/M13.md) | More work types and settings (optional) | 4 |
| [M14](milestones/M14.md) | Enterprise features (optional) | 5 |
| [M15](milestones/M15.md) | Judging the AI's work (first half right after M5.6) | 4 |
| [M16](milestones/M16.md) | The firm learns too (optional) | 2 |
| [M17](milestones/M17.md) | Fit another firm: its own rules and exercises, and any sheet layout (D-038) | 4 |

House rules that apply to every slice:
- **Junior sees it first.** Any slice that shows data about a junior to a manager shows the same data to the junior (D-013).
- **No per-incident manager alerts.** No slice may add a notification, feed or view that tells a manager about a single mistake.
- **Personal data is deleted with the account.** Any new table holding a person's data cascades from `users` and is added to `apps/api/test/db/delete-user.test.ts` (M3.8).
- **Scoped by organization.** Every new table has `organization_id`; every query filters by it.
- **LLM calls go through the client** (M2.8). Tests use recorded responses, never a live model.
- **Numbers are computed, never generated.** If an LLM writes text containing a number, the number comes from the backend and is checked after generation.

Every slice answers five questions:
- **Goal:** what exists when it's done.
- **Why:** why the project needs it and what it unblocks.
- **Read first:** what to read or know before starting.
- **Tasks:** the steps.
- **Done when:** how to check it's finished.

**Format** (kept compatible with SkillGraph's `scripts/github_setup.py`, in case you want a board):
- Milestone: `## M<n> · <title>`, then its goal and what you can try at the end.
- Slice: `### M<n>.<k> · <title>`, then one line of tags: `` `area:…` `size:S|M|L` `depends:…` `` and optionally `` `contract:yes` ``, then the five sections.
- Areas: infra, backend, frontend, ai, data, eval, research, docs.
- Size: S = a few hours, M = about a day, L = several days (split it if it grows).
- `contract:yes` means the slice defines something later slices build on. Change it only through a new decision in the private `DECISIONS.md`.
