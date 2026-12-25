# API contract (M2.6)

Every endpoint of the MVP: who may call it, what it takes, what it answers, and who can see it. The screens that use them are in `screens.md`.

**Status column:** `built` means it is on `main` and described as the code behaves. A slice number (`M4.5`) means that slice builds it. `outline` means the path and purpose are agreed, and the slice settles the details. A change to anything else here needs an update of this page.

The endpoints are in these parts. The rules below apply to all of them.

| Part | Sections |
|---|---|
| [People and playbook](api/people-and-playbook.md) | People (admin) · Playbook |
| [Work items and checks](api/work-and-checks.md) | Work items (junior, their own) · Checking |
| [Conversations with the mentor](api/conversations.md) | Conversations (junior, their own) |
| [Reviewing AI drafts](api/exercises.md) | Exercises (junior, their own) |
| [Progress, managers and shared examples](api/progress-and-managers.md) | Skills and progress (junior, their own) · Managers · Shared examples, questions and the view log |
| [Readiness reports and admin](api/reports-and-admin.md) | Readiness reports · Admin: disputes and rule health |
| [Missed problems](api/missed-problems.md) | Reporting what the checker missed · The admin's decision |

## Rules for every endpoint

| | |
|---|---|
| Address | The web app calls `/api/...`. The proxy removes `/api`, so paths here start without it. |
| Signing in | A session cookie. No cookie, or an expired one: 401 `not_signed_in`. |
| Role | Checked before the input: the wrong role gets 403 `forbidden`. |
| Someone else's data | 404, never 403, so an answer doesn't confirm that something exists. The database refuses it too (row-level security, `schema.md`). |
| Format | JSON in and out. Uploads are `multipart/form-data`. |
| Headers | Every answer has `Cache-Control: no-store` and may not be shown in a frame. |
| Unknown fields | Ignored, except inside an email's `content` and inside a rule, where they are an error. |
| Moments | ISO 8601 in UTC: `2026-12-08T09:30:00.000Z`. The web app shows local time. |
| Days and months | `2026-12-08` and `2026-12`. A month runs from its first to its last day in UTC. |
| Rates | Unrounded fractions, `0.15`. The web app rounds to whole percents. |
| Text | Codes and data, never interface sentences. Exceptions, because they are content: playbook text, the mentor's messages, and the wording of summaries and reports (M7.5). |
| Missing values | `null`. The text of old work is `null` once it has been cleared (M3.8). |

### Errors
```
{ "error": { "code": "invalid_input", "fields": ["content.subject"] } }
```
`fields` comes with `invalid_input`, `issues` with `not_the_template`. Any endpoint can answer:

| Status | Code | When |
|---|---|---|
| 401 | `not_signed_in` | no valid session |
| 403 | `password_change_required` | the password is one an admin set (D-031). Checked before the role. Only `GET /me`, `GET /me/password-resets`, `POST /me/password` and signing out answer |
| 403 | `forbidden` | signed in with the wrong role |
| 403 | `wrong_origin` | a change asked for by a page of another site or port |
| 404 | `not_found` | no such path |
| 413 | `request_too_large` | more than 3 MB; `file_too_large` for an upload |
| 422 | `invalid_input` | wrong input; `fields` names it by its path, and is empty when the body isn't readable JSON or form data |
| 500 | `internal_error` | our fault |

The tables below list only further errors. Signing in and out is the exception to the format: Better Auth answers `{ "code": "INVALID_EMAIL_OR_PASSWORD", "message": "..." }`.

### Long lists
Most lists are short (one firm, one junior) and come whole. Lists that only grow, marked **paged**, take `?limit=` (1 to 100, default 50) and `?after=`, and answer `{ items, next }`. Pass `next` as `after` for the next page; `null` means the end. Newest first.

## Signing in

| Endpoint | Who | Status | Takes | Answers |
|---|---|---|---|---|
| `POST /auth/sign-in/email` | anyone | built | `{ email, password }` | 200 `{}` and the cookie; 401 for a wrong email or password, without saying which; in production 429 after 3 tries in 10 seconds |
| `POST /auth/sign-out` | signed in | built | `{}` | 200 |
| `GET /me` | signed in | built | | `{ user: { id, name, email }, organization: { id, name }, role, mustChoosePassword, textGoesTo }`, role `junior`, `manager` or `admin`. `textGoesTo`: the other companies whose AI reads people's work, such as `["Google"]`; empty unless answers are live |
| `GET /me/password-resets` | signed in | built | | `{ resets: [{ admin: { name } or null, at }] }`: each time an admin set a new first password for the caller, newest first (D-032). `null` once the admin's account is deleted |
| `POST /me/password` | signed in | built | `{ currentPassword, newPassword }`, the new one 12 to 128 characters | `{ changed: true }` and a new cookie. Every other session of the person ends. 422 `wrong_password`, 422 `same_password`; in production 429 `too_many_tries` after 3 tries in 10 seconds |
| `GET /health` | anyone | built | | `{ status, database }`; 503 when the database doesn't answer |

No other endpoint of Better Auth is open (M10.2); `POST /me/password` calls its change-password itself. With them people could rename themselves or read their session token.
