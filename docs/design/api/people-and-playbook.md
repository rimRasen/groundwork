# People and playbook

Part of [api.md](../api.md).

## People (admin)

| Endpoint | Status | Takes | Answers | Errors |
|---|---|---|---|---|
| `GET /admin/users` | built | | `{ users: [{ id, name, email, role, managerIds }] }`, by name | |
| `POST /admin/users` | built | `{ name, email, password, role }`, password 12 to 128 characters. The person must choose their own at the first sign-in (D-031) | 201 `{ id }` | 409 `email_taken` |
| `PUT /admin/users/:id/password` | built | `{ password }`, a new first password for somebody who forgot theirs | `{ reset: true }`. All their sessions end, and they must choose their own again. They are told who did it and when: `GET /me/password-resets` ([api.md](../api.md)) | 404 `person_not_found`, 409 `cannot_reset_yourself` |
| `POST /admin/assignments` | built | `{ managerId, juniorId }` | 201 `{ assigned: true }`, also when it already was | 422 `invalid_assignment`: not a manager and a junior of this firm |
| `DELETE /admin/assignments/:managerId/:juniorId` | built | | `{ assigned: false }`, also when it already was | |
| `DELETE /admin/users/:id` | built | | `{ deleted: true }`. Everything of theirs goes too | 404 `person_not_found`, 409 `cannot_delete_yourself` |

Without the `DELETE` on assignments, a junior who changes manager stays visible to the old one.

**Who can see it:** admins see names, email addresses and who manages whom. Never skills, coaching or work, nor the list of somebody's password resets.

## Playbook

| Endpoint | Who | Status | Takes | Answers | Errors |
|---|---|---|---|---|---|
| `GET /playbook` | signed in | built | | `{ documents: [{ id, path }], skills: [{ id, area, name, description }], rules: [RuleNow] }` | |
| `GET /playbook/rules/:id` | signed in | built | | `RuleNow` and `versions: [{ version, scored, createdAt, rule }]`, newest first | 404 `rule_not_found` |
| `GET /playbook/sections/:document/:section` | signed in | built | `CCS`, `2.2` | `{ document: { id, name }, section, title, text }` | 404 `section_not_found` |
| `GET /playbook/hard-for-everyone?month=` | signed in | built | a finished month, default the last one | `{ month, rules: [{ id, title, skill, juniors }] }`; `juniors` is how many had enough checks. Never who | |
| `POST /admin/playbook/rules` | admin | built | a rule (`playbook.md`) | 201 `{ id, version }` | 409 `rule_exists` |
| `PUT /admin/playbook/rules/:id` | admin | built | `{ version, rule }`, the version the admin was looking at | `{ id, version }`; the same version if nothing changed | 404 `rule_not_found`, 409 `rule_changed`: someone else saved first |
| `PUT /admin/playbook/rules/:id/enabled` | admin | built | `{ enabled, version? }` | `{ id, enabled }` | 404 `rule_not_found`; 409 `rule_changed` |

- **Hard for everyone** looks at the 90 days up to the end of the month (`skill-model.md`). A rule with fewer than 5 juniors who had at least 3 checks is left out, so that nobody can be recognised.
- **Switching** with a `version` is refused if there is a newer one, so numbers about an old version can't switch off its repair. A rule that is off closes its open conversations at the next check as `fine_as_it_is`, which counts nowhere.
- `RuleNow` is `{ id, enabled, version, scored, rule }`. Read `enabled` there: inside `rule` it is always `true`. For a junior it also has `reason`, and `rule` is shorter (below).
- When a rule is refused, `fields` holds paths inside the rule: `check.params.pattern`.
- `rule` may have `questions`, one or two (D-023). A refused one is named in `fields` as `questions.0`.
- **What a junior gets of a rule (D-036):** `{ id, title, statement, skill, severity, source: { document, section }, applies_to }`, in the list, in a single rule and in every version of it. `reason` beside it says why the rule matters, in the mentor's words (`apps/api/src/mentor/reasons.ts`), or the general sentence for a rule without its own. It belongs to the rule, not to a version.
  - **Not in the answer:** `questions`, `examples`, `check`, `applies_when` and `location`. The mentor shows the questions and the good example step by step, and a question could be looked up to find its rule.
  - Fields are picked, not removed (`forJuniors` in `apps/api/src/playbook/playbook.ts`). A test fails for a new field of a rule until somebody decides on it.
  - A version that changed only what is left out is still in the list. Nothing says what changed.
- No finding says which rule it is about before level 3, so the web app must never guess the rule from a place.
