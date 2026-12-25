# 11 · Deleting an account

As `priya@quillmont.example`, with Tess from [script 1](01-admin-setup.md). About 2 minutes.

| | Do | Expected |
|---|---|---|
| 1 | "Delete" in the row of Tess Moreau | What is deleted, that it can't be undone, and "Delete everything" is off |
| 2 | Type another name | It stays off |
| 3 | Type `Tess Moreau`, press Enter | "Tess Moreau was deleted, with everything that belonged to them." The row is gone |
| 4 | In the window where Tess is signed in, open any page | The sign-in page |
| 5 | Sign in as Tess with the right password | "That email or password isn't right." |
| 6 | Look at your own row | No button to delete yourself |

What is left in the database is checked by `apps/api/test/db/delete-user.test.ts` and `delete-person.test.ts`.

**Run on 25 December 2026:** all as expected, again after own passwords.
