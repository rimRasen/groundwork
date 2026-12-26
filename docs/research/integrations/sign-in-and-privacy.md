# Sign-in, risks, and what people must be told

Part of [integrations.md](../integrations.md). Numbers in brackets are [sources](sources.md). Statements about our own app come from `apps/api/src/app.ts`, `http.ts`, `auth/auth.ts` and the [security checklist](../../qa/security-checklist.md). **Nothing here was tried.**

## How it works today

1. Signing in gives the browser a *cookie*, a small piece of data that it sends back with every request. Scripts can't read it.
2. The cookie is `SameSite=Lax`: the browser doesn't send it when a page of ours sits inside somebody else's page.
3. Any change asked for by another origin is refused (`fromOurPages`), and no other site may read our answers.

This is why the ways differ so much:

| Way | Does sign-in still work? | What must change |
|---|---|---|
| Paste, upload, following a saved file | Yes, it is our own page | Nothing |
| Browser extension | Mostly. With permission for our address, Chrome treats the extension's requests as if they came from our own site, so the cookie goes along [39] | The extension has an origin of its own, so rule 3 refuses its changes. Allow **one** extension by its id |
| Outlook or Excel add-in on the web | **No.** Our page sits inside Microsoft's (rule 2) | HTTPS, and either a cookie that also works inside other pages (`SameSite=None; Secure`) or a token |
| The same on the desktop | Probably, our page may count as the main one there. Not confirmed | HTTPS |
| Google Sheets | No | A token, and permission for a Google address |

**Origin inside an add-in:** its page comes from our own server, so rule 3 is met without a change. Only the cookie is the problem.

**A token** is a password-like text that the program keeps and sends itself. Our sign-in library offers this, and warns to use it only where cookies don't work [40]. M11.2 and M12.2 plan "login with a token". **For the extension I would drop that:** no token means nothing to steal from its storage. For add-ins on the web, compare the token with a special cookie then; browsers increasingly block or separate cookies inside other pages [41].

## Risks, plainly

| Risk | Way | What to do |
|---|---|---|
| **Whoever controls the extension acts as the signed-in person,** a manager or admin too. An allowed origin can call every route | Extension | Allow it only the routes it needs (own work, checks, conversations, the rule text), never people, reports or team. Juniors only |
| The mail page shows content written by strangers, and our script runs in it | Extension | That script only hands over text. It never sees the session or our answers; the panel does the talking. Chrome gives the same advice: don't let the script name an address to call [42] |
| Trusting all extensions with one pattern | Extension | Name exactly one id. The sign-in library warns about this too [43] |
| A cookie that works inside other pages takes away one of two protections against other sites | Add-ins | Keep the origin check, and say in a header that only Microsoft's pages may frame ours |
| The checklist wants "no frames" for a hosted version | Add-ins | An add-in needs the opposite, for the pane's page only |
| A tunnel makes this computer's server public | Add-ins, Sheets | Not with the demo password. `APP_ENV=prod` and the hosting list of the checklist first |
| A self-made certificate that the computer trusts | Add-ins | Only for `localhost`; keep its key out of the repository |
| Quoted emails of clients reach the AI provider | All email ways | Cut them off, and show what will be sent before it is |

## What each could read beyond the one email or sheet

| Way | Permission it asks for | Could technically read |
|---|---|---|
| Extension with `activeTab` | The tab you click it in, until you leave the site or close it | **The whole mailbox page of that tab**, not only the draft. That it takes only the draft is our code's promise |
| Extension with a fixed permission for Gmail | "Read and change your data on mail.google.com" (from memory, not looked up) | All mail shown, at any time. Avoid |
| Outlook add-in, "read item" | The open email | Only that email, also one you *read*, if the add-in is offered there. Offer it only when writing |
| Excel add-in, "read/write document" | The open workbook, also to change it | All sheets, not only `WP` |
| Sheets add-on, current file only | The open spreadsheet | The same |
| Following a file | One picked file | Only that file |

The add-ins are better than the extension here: **Microsoft enforces their limit, ours would only be promised.** With `activeTab` the browser at least enforces *when*.

## What to tell people

[responsible-use.md](../../responsible-use.md) says that the AI provider gets the whole email with name, subject, attachment names and signature, or the whole workpaper. Nothing about that changes. New to say, for any way inside a program:

1. What is read, and that it happens only when you click. For the extension also: what it *could* read.
2. The exact text before it is sent the first time, and afterwards "What was sent" for each check (M11.5).
3. That quoted emails, other sheets and hidden sheets aren't sent.
4. That sending the email or saving the file tells Groundwork nothing.
5. That managers get exactly what they get today, and nothing about whether somebody uses it.
6. For Excel: why Microsoft's question mentions changing the workbook, and that we don't.

**In a real firm,** the text would be real client text. By [Google's terms](../../responsible-use.md#what-the-ai-sees) it must not go to the free service. Today's paste page needs a deliberate act for each email; a button inside the mailbox makes it easy to send a real one by accident. **While the free service is used, whoever tries it should do so in a mailbox with invented emails only.**
