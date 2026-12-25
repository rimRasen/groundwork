# Coaching inside the mail program and the spreadsheet: what is possible

Slices M11.1 and M12.1. Documentation read on **2026-12-25**. This prepares two decisions. The one for spreadsheets is made: our page follows the saved file (D-035, built in M3.9). The one for email is open. Apart from [following a file](integrations/spreadsheets.md), nothing was tried, so "possible" means "documented", not "seen working".

| Part | What is in it |
|---|---|
| [Email](integrations/email.md) | Five ways, each with limits, needs and permissions; the slices of M11 |
| [Spreadsheets](integrations/spreadsheets.md) | The same for six ways; the slices of M12 |
| [Sign-in and privacy](integrations/sign-in-and-privacy.md) | Cookies, origins, risks, what people would have to be told |
| [Sources](integrations/sources.md) | Every address, how it was read, where sources disagree, what couldn't be confirmed |

## Words used here

- **Browser extension:** a small program added to Chrome or Edge. It can read the page in a tab and open a panel beside it (the *side panel*).
- **Add-in** (Microsoft) or **add-on** (Google): an official extra inside Outlook, Excel, Gmail or Sheets. It can do only what Microsoft or Google offers.
- **Task pane:** the column beside an email or sheet in which a Microsoft add-in shows its own web page.
- **Sideloading:** installing your own unfinished add-in for yourself, without a store.
- **Origin:** protocol, name and port of a web address, such as `http://localhost:5173`. Our API refuses changes that come from any other origin.
- **HTTPS, certificate:** an encrypted address, and the file that proves whose it is.

## Email

| | Reads the draft | Marks words in it | Our panel beside it | Needed to try it | How fragile |
|---|---|---|---|---|---|
| **Browser extension** (Gmail, Outlook on the web) | Yes, from the page | Probably, without changing the email | Yes | Chrome or Edge, developer mode. No fee, no administrator, no HTTPS | **High:** depends on how the mail page is built |
| **Outlook add-in** | Yes, officially | **No.** Only by changing the email | Yes | Outlook.com or Microsoft 365 mailbox, HTTPS. No administrator | Low |
| **Gmail add-on** | Recipients yes; **no documented way to read the text** | No | No, only Google's building blocks | Google account | Low, but not usable |
| **Paste** (today) | What you paste | Yes, in our page | It is our page | Nothing | None |

**Recommendation: choose the browser extension as the direction, for Gmail first, and build it only after a week of trying paste with the two windows side by side.**

| Real option | For | Against |
|---|---|---|
| **A. Browser extension** | The only one that can both mark words and show the panel. Works with the server on this computer and nearly unchanged sign-in | Breaks when Gmail changes. Doesn't reach the Outlook program on the desktop |
| **B. Outlook add-in** | Official and stable; the same add-in runs on the web and on the desktop. The honest choice for a real firm | No marks. Needs HTTPS and a different sign-in. Loading it from this computer into Outlook on the web may be blocked by the browser |
| **C. Stay with paste** | Free, reads only what you give it | The compromise remains: copy there, copy back |

**What would change my mind:** a real firm or tester on desktop Outlook (then B); the marking test in Gmail fails (then B or C); Gmail breaks the extension twice within a few months (then C); the week with paste shows that switching windows isn't what bothers you (then C).

## Spreadsheets

| | Reads the sheet | Marks cells | Our panel beside it | Needed to try it | How fragile |
|---|---|---|---|---|---|
| **Our page follows the saved file** | After each save | Yes, in our page | It is our page, beside Excel | Chrome or Edge. Any program that saves .xlsx | Low: swapped files were tried and work; real Excel wasn't |
| **Excel add-in** | Yes, also unsaved | It can select a cell. Colouring **changes the workpaper** | Yes | Excel on the web (free) or on the desktop (paid), HTTPS | Low |
| **Google Sheets add-on** | Yes | As above | Yes, with work | Google account; **a server on the internet** | Low |
| **Browser extension on Excel for the web** | No documented way | No | Yes | Chrome or Edge | Very high |
| **Small watching program** | After each save | In our page | No | A program of ours that runs all the time | Medium |
| **Upload** (today) | What you upload | Yes, in our page | It is our page | Nothing | None |

**Recommendation: first let our own page follow the saved file. Decide on the Excel add-in after that, and don't build for Google Sheets.**

| Real option | For | Against |
|---|---|---|
| **A. Follow the saved file** | About one slice. No new sign-in, no HTTPS, no Microsoft account, permission for one file. The existing route for a new version of a workpaper can take it | Not *inside* Excel. Works only after saving, only in Chrome and Edge |
| **B. Excel add-in** | Really inside the program. Official, and most of the panel can be used again | About five slices. The normal way in needs permission to change the workbook, even for reading only. HTTPS and new sign-in |
| **C. Stay with upload** | Nothing to do | A new upload for every correction, which works against revising |

**What would change my mind:** B at once if you have desktop Excel and a short trial shows our page opening in its task pane; C if Excel's way of saving makes the browser lose the file.

## Two findings that change the plan

1. **M12.3 as written would break a house rule.** Coloured cells are saved in the workpaper. A manager who opens the file would see every single mistake (D-013), and M12.4 says that the add-in never edits cells. The pane should list the findings and *select* the cell instead.
2. **Checking "instantly in the page" (M11.2) would bypass our own rules.** Which problems are shown is decided on the server: help that fades (M6.7), looking first (M5.8), evidence. The API already answers exact checks at once, so the extension should only ask it.

## Does it matter that juniors draft with AI in these programs?

**It makes being inside more valuable, but doesn't change the order.**

- Copilot and Gemini write straight into the email or the cells. The moment that matters is between "inserted" and "sent", and it happens there, not in our page.
- **Every way sees only the result.** None of them learns from the documented interfaces I read who wrote it. The junior still has to say so, as today, and we don't try to detect it (D-020).
- **For email** this weakens the add-in a little: Outlook already has "Coaching by Copilot", in the same place, with a button that applies all suggestions. We would stand beside a tool that does the opposite. What sets us apart is the firm's own rules and not fixing it for them.
- **For spreadsheets** it favours the add-in in the long run: AI changes many cells at once, and an add-in can notice changes and read formulas. But today we read values only, and our rules check how work is written up. Until that changes, the add-in would show the same findings in a nicer place.
- So the better answer to AI drafts is probably M15.4 (one checking question before the first check), wherever the panel is.

## A cheaper first step

1. **No code:** use Groundwork for a week with the two windows side by side. Note each time you didn't bother, and why. I haven't checked how our pages look at half width.
2. **One slice:** the page follows the saved workpaper (option A above). This removes the most annoying repetition, the upload after every correction.
3. **Half a day each, thrown away afterwards:** can an extension mark words in Gmail without changing the draft? Does Excel open a pane from this computer? These two answers decide more than further reading.

Together they show most of the value: the junior revises in the real program and sees the conversation react. They don't show whether juniors would *use* it unprompted. Only real people could, and there are none.

## Size

Compared with M11.2 to M11.5 (three M, one S) and M12.2 to M12.4 (three M). Rough guesses, not measured.

| Way | Slices |
|---|---|
| Our page follows the saved file | 1 M |
| Browser extension, Gmail only | 2 M and 2 S; each further mail program one more S to M, again and again |
| Outlook add-in | 2 M and 1 S |
| Excel add-in | 2 M and 2 S; about one M less if the Outlook add-in exists, because HTTPS and sign-in are the same |
| Google Sheets add-on | 3 M, plus hosting |

All but the first need one more S before: making the mentor panel usable outside the web app.
