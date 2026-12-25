# Email: the ways in, one by one

Part of [integrations.md](../integrations.md). Numbers in brackets are [sources](sources.md), all read on 2026-12-25. Sign-in and what people must be told: [sign-in-and-privacy.md](sign-in-and-privacy.md).

**The same for every way:**
- **Who is it to?** Groundwork needs the engagement and the client, not an email address. Our register has no addresses, so the panel must ask, as our form does today. M11.2 to M11.5 don't mention this.
- **Replies contain other people's text.** The quoted emails below a reply are the client's words. They must be cut off before sending, or the check judges them and the AI provider reads them.
- **We check plain text, mail programs write formatted text.** Lists, links and signatures must be turned into text the same way every time, or places move.
- **"Send" isn't "submit".** Sending the email tells Groundwork nothing. The junior has to press our button.

## 1. Browser extension

**Reading.** An extension may run a script in a page and see the same page content as the reader [1]. With the permission `activeTab` it can do that only after the person clicks it, only in that tab, and installing it shows no warning [2]. So "read the draft only on click" (M11.5) is enforced by the browser, not just promised.

**Marking.** Browsers can colour words without changing the page's content (CSS Custom Highlight API, in all current browsers since June 2025) [3]. That matters: a mark put *into* the draft would be saved with it and could be sent to the client. *Not tried in Gmail or Outlook.* `marks.ts`, which moves marks along while somebody types, works on plain text and could be used again.

**Panel.** Chrome's side panel shows an extension's own page beside the tab [4]. It isn't part of the mail page, so the mail page can't restyle or read it.

**To try it.** Switch on developer mode and load the folder [5]. No store, fee or account. A store listing would need a one-time fee [6] and a review. A firm may forbid extensions; ours can't change that.

**Server on this computer.** Works: an extension may name `localhost` as an address it talks to. Since Chrome 142, websites need permission to reach this computer [7]. A member of the Chrome extensions team wrote that extensions with the right address permission aren't affected, after two bugs were fixed in November 2025 [8]. That is a forum answer, not documentation.

**Fragility: high.** Neither Google nor Microsoft offers a documented way to find the draft in the page; I found none. The makers of InboxSDK, a library for Gmail extensions, say that many features need continuing maintenance as Gmail changes [9]. It could save work for buttons in Gmail, but it is a new dependency and helps only there. A panel opened from the browser's toolbar needs no button in Gmail at all, only the place of the draft, and so breaks less.

**Reach.** Gmail and Outlook in the browser. Not the Outlook program on the desktop.

## 2. Outlook add-in (Office.js)

**Reading.** Officially, with the permission "read item": the open email's text, subject, recipients and attachments [10]. For replies it can return only the new part in Outlook on the web and the new Outlook, but not in classic Outlook [11]. Microsoft advises asking for the formatted text there, because plain text isn't always reliable [11].

**Marking: no.** The methods for the text of an email only read, add or replace [11]. A mark would mean rewriting the draft with colours in it, which needs a higher permission and breaks "the mentor never edits". The panel can quote the words instead.

**While writing.** The add-in can ask again at any time while its pane is open. There are events for changed recipients and attachments, but none for changed text [12]. Add-ins that start by themselves need an administrator, unless listed in Microsoft's store [12]. We don't need that.

**Panel: yes,** in the task pane, which shows our own web page.

**To try it.** Outlook.com (free) or Microsoft 365. Gmail and other mailboxes don't work in Outlook on Windows or on the web [13]. You upload a description file (the *manifest*) yourself, without an administrator [14]; a firm can switch that off. Our page needs HTTPS; a certificate you made yourself is fine for testing if the computer trusts it [15].

**Server on this computer: uncertain in the browser.** Chrome asks before a public website reaches this computer, and a page inside another page needs that page's cooperation as well [7]. In December 2025 this blocked developers of apps inside Microsoft Teams, and Microsoft's answer was to use a tunnel (a public address that leads to your computer) [16]. **I found nothing from Microsoft about Outlook or Excel.** A tunnel would put a server with a published demo password on the internet, so not without other changes first.

**Fragility: low.** Announced changes that touch us little:
- Older add-ins (COM, VSTO) don't work in the new Outlook [13]. Office.js is what stays.
- The old sign-in tokens of Exchange are switched off [10], and Exchange Web Services is being retired [15]. We'd use neither.
- Classic Outlook: Microsoft's own page says supported until at least 2029; news reports of December 2026 say 2035 [17].

## 3. Gmail add-on

**Not usable for this.** While somebody writes, Google offers the recipients, and a way to insert text [18]. The list of data an add-on receives has no field for the draft's text [19]. A detour would be to look for the draft through the general Gmail interface with permission to read **all** mail, which Google itself calls very broad and restricted [20]. That contradicts M11.5.

Its panel is made of Google's building blocks ("cards") [21], so our mentor panel would have to be written again. The code runs at Google, which can't reach a server on this computer.

## 4. Staying with paste

It reads exactly what you give it, marks words, and never breaks. The price: copy there, revise here or there, copy back. What it can't do is be there at the moment of sending.

## What of ours could be used again

| | Extension | Outlook add-in | Gmail add-on |
|---|---|---|---|
| `packages/core` | Types and limits. The checks should stay on the server ([why](../integrations.md#two-findings-that-change-the-plan)) | Same | Same |
| Mentor panel | Nearly all: `mentor-panel`, `conversation`, `use-check`, `use-conversations`, about 930 lines. To loosen first: the fixed address in `api.ts`, and `where-text-goes`, which reads the person from the web app's routes | Same | Nothing |
| Marks | `marks.ts`; the drawing is new | Nothing | Nothing |
| API | Everything. New: one more allowed origin | Everything. New: sign-in inside another page | Everything. New: sign-in, hosting |

## What the slices would have to say instead

| Slice | If extension | If Outlook add-in |
|---|---|---|
| M11.2 Skeleton and login | No login of its own: it uses the session of the web app. No checks in the page. The button is the browser's, not one inside Gmail | HTTPS and sign-in become most of the slice. `apps/extension/` becomes an add-in |
| M11.3 Check | Merge with M11.4, because findings are shown in the panel first. Add: ask for engagement and client, cut off quoted emails. Marks become a small slice of their own, Gmail only | Same, without marks. "Same findings as in the workspace" stays the test |
| M11.4 Panel | Part of M11.3 | Part of M11.3 |
| M11.5 What it reads | Stays. `activeTab`, `scripting`, `sidePanel` and our own address, nothing else | Stays: "read item" |
