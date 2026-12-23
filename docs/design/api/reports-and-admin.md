# Readiness reports and admin

Part of [api.md](../api.md).

## Readiness reports

| Endpoint | Who | Status | Takes | Answers | Errors |
|---|---|---|---|---|---|
| `GET /reports` | manager, junior | M7.4 | `?junior=` for managers | `{ reports: [{ id, junior, from, to, state }] }` | |
| `GET /reports/:id` | manager, junior | M7.4 | | `Report`; a manager's visit is logged | |
| `POST /reports/:id/share` | manager | M7.4 | | `{ state: "shared" }` | 409 `report_not_a_draft` |
| `PUT /reports/:id/comments` | junior | M7.4 | `{ comments: [{ section, text }] }`, can be changed until it is final | `{ state: "commented" }` | 409 `report_final` |
| `POST /reports/:id/finalize` | manager | M7.4 | | `{ state: "final" }` | 409 `waiting_for_comment`, `unanswered_question`, `report_final` |

```
Report = {
  id, junior: { id, name }, manager: { id, name } | null,
  from, to, state: "draft" | "shared" | "commented" | "final",
  skills: [Estimate],
  strengths: [{ skill, text }], needsSupport: [{ skill, text }],
  comments: [{ section: "skills" | "strengths" | "needs_support", text }],
  questions: [{ id, skill, text, answer }],
  createdAt, sharedAt, finalizedAt
}
```
- 404 `report_not_found`, also for the junior while it is a draft.
- `unanswered_question`: the junior asked about a number in these months, or about the report, and nobody has answered.
- `waiting_for_comment` until the junior has commented or 7 days have passed since sharing.
- No score and no recommendation: there is no field for one.
- A PDF is the browser's print of the page, not an endpoint.

**Who can see it:** the junior and their managers, the same content. As a draft only the managers, but every number in it is already on the junior's page.

## Admin: disputes and rule health (M8, outline)

| Endpoint | Slice | What |
|---|---|---|
| `GET /admin/disputes?status=` | M8.3 | **paged.** Rule, finding, the revision it is on, the junior's reason. Not who the junior is, though an email's signature may say it |
| `PUT /admin/disputes/:id` | M8.3 | `{ decision: "upheld" or "rejected" }`; 409 `already_decided` |
| `GET /admin/rules/health` | M8.3 | per rule: opportunities, findings, disputes, upheld, false alarms, missed. Counts only |
| `GET /admin/missed-problems`, `PUT /admin/missed-problems/:id` | M8.4 | **paged.** Reports of problems the checker missed, and the decision |
| `POST /admin/playbook/imports`, `GET /admin/playbook/imports/:id` | M8.1 | upload a document; the proposed rules with their passage |
| `PUT /admin/playbook/proposals/:id` | M8.2 | edit, approve or reject a proposal |
| `POST /admin/playbook/rules/test` | M8.2 | run a rule on its own good and bad example |

**Who can see it:** admins. Managers can call none of these.
