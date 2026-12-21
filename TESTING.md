# Testing Drawdown

Install link: [Install Drawdown on your Jira site](https://developer.atlassian.com/console/install/26b8449c-ab12-445d-a66f-6c3b3386f99d?signature=AYABeHIiU8Ucco7qnKo4U33wp2MAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBJs0xSE%2BhhCBfD7f8GYvQyQAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDNg7FkLMl8nuxVN3WAIBEIA7xTBkkLbDbg3jJJerzX7FQPP5acWl7yb8yfQuzjyci9oX1Il%2F3Glw7RaPCqCmdnRdRr7woxXBK5oTgXEAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgHV7UpStoG8777W3EIdO25sAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMwl61nntj5bz1Bv1vAgEQgDsIcvgcW77vxE4V0uTOi8tlo7wEteyUuaHxwIwTXOVXqnKJ6NlsHtojAPkBBOhkAGEcXLfJwOC7zaiJpgAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAZsdPUc3NKu6%2FF2cfSLZkx4AAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAzidYqZyPlubvqHriICARCAO3%2Fs9kA37FPiglP2acfWPzQXUtc%2FqUGFOYFlzVsKHHItIUgX8g6tea3US7Gm6JF%2B6EAxLsE9ujVep6gPAgAAAAAMAAAQAAAAAAAAAAAAAAAAAHNLeuEZe59J6MHG5JBZ0MH%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADL5mQcSBxA44AJ9WvoCF7RboYVpCte8yT%2Fk0h5nW%2BfC%2BVq8tfUf%2BYsq5yLOyVMPmwhl%2FgFZlT4Smu0ddWabZXjMZk8%3D&product=jira) (production, version 3.8.0, 21 Dec 2026)

Privacy: https://usv240.github.io/drawdown/#privacy. Source and questions: https://github.com/usv240/drawdown

**Terms.** FRN: funding request number, one funded request. BEN: billed entity number, one school, library or consortium. CRN: consultant registration number, one consultant firm. BEAR: the form a school uses to claim its discount back after paying a bill in full. SPI: the route where the service provider invoices USAC instead. EPC: USAC's filing portal. Form 486: the form that tells USAC service has started.

**Dates.** The 43 Ask for extension deadlines in the ESC Region 12 book all fall on 28 Jan 2027, during judging. If you test after that date, they stay in Ask for extension until 12 Feb 2027 (the 15-day window to ask through a USAC Customer Service case), then move to Waiver only, and the sample bill in step 9 shows a red past-deadline check instead of a ready line. From 28 Jan to 25 Feb 2027, use the second sample FRN given in step 9 instead. Counts below are as of 18 Dec 2026; USAC's data changes daily. The Ask for extension lane counts deadlines within 60 days, so it grows as new ones come into range: from 31 Dec it also holds an FRN due 1 Mar 2027 (44 FRNs, $1,141,410.34), and from 17 Jan one due 18 Mar 2027 (45 FRNs, $1,165,910.34). The 43 due 28 Jan are among them. From 29 Jan to 12 Feb, **Prepare the extension request** lists the 43 as a drafted USAC Customer Service case, because their deadline has passed, and the EPC list holds only the FRNs not yet due. From 29 Jan a new book tracks about 1,140 FRNs, because requests whose deadline passed more than a year ago drop out. ESC Region 12 may ask for these extensions or invoice before you test; then the lane holds fewer FRNs. That is Drawdown reading USAC's record as it changes.

Drawdown needs a Jira Cloud site with Jira Service Management. Rovo is needed only for the agent step. Setup needs a Jira admin. Everything Drawdown reads is public USAC Open Data, so you can test with any real consultant or entity number.

## The quick path (about 20 minutes, most of it waiting for the first sync)

1. Install Drawdown from the link above and open **Apps, Drawdown**.
2. In **Consultant number (CRN)** type `16062048` (ESC Region 12 E-Rate Consulting, a public Texas service center) and click **Preview from USAC**. In a few seconds you see how many funding requests and clients the book holds and how many fall in each lane. The book is created in the next step. Preview needs a Jira admin and runs once every 10 seconds per person.
3. Type a project key that is free on your site (for example `EBOOK`) and click **Create the book**. The book appears as soon as USAC answers, usually within two minutes; the Jira work items fill in behind it (about 10 minutes for this book of about 1,200 work items; about 1,140 from 29 Jan). If the screen still says it is reading the book after two or three minutes, reload the page; the Health tab shows the run's figures once it ends. Steps 4 to 8 work while the work items fill in; step 9 needs the first sync done.
4. On the **Book** tab, read the banner: how much money is still to invoice with the extension still open to ask, and the last day to ask. The **Ask for extension** lane is open.
5. Click **Prepare the extension request**. You get the comma-separated FRN list that USAC's EPC extension request takes, and the same list per client. Close it with **Close** or Escape. (**Mark prepared** only records who and when in Drawdown; it sends nothing to USAC.) From 29 Jan to 12 Feb 2027 the 43 FRNs due 28 Jan appear as a drafted USAC Customer Service case instead, and the EPC list holds only FRNs not yet due.
6. Open **Evidence**: Drawdown's invoice deadline against USAC's own date on every funding request in the book, the match rate, and why each difference occurs.
7. Open **Developers**, choose **Extension request batch** and click **Run live call**. Under `epcRequest`, the JSON gives the same FRN count, client count, total and FRN list as **Prepare the extension request** in step 5. This is the same handler an MCP client calls. (The **Money at risk** tool looks further ahead, to the next 31 March, so its count can be higher.)
8. Show the Paid bills form in the portal (one time, about 30 seconds). Jira has no API for this, so a Jira admin does it once: in the book project open **Space settings, Request management, Request types**, open the **...** menu on the **Paid bills** row, choose **Portal group, Edit**, tick **General** and save. Until then Jira marks Paid bills "Hidden from portal", and the book screen shows Jira admins, above the tabs, **Clients cannot send paid bills yet** with **Open request types** (the page above) and **Check again**. After you save, press **Check again** and the notice goes.
9. Send a sample bill. Wait until the book's work items have filled in (the Health tab shows the first sync as done). Which FRN to use: until 27 Jan 2027, `2599040739` below; from 28 Jan to 25 Feb 2027, `2599018125` (given after the answers).

   In the book project, click **Raise a request**, choose **Paid bills** and answer exactly:
   - Summary: any short text, for example `Sample bill for testing`
   - FRN: `2599040739` (Cleburne ISD, basic maintenance, FY2025, 80% discount, in Ask for extension)
   - Customer billed date: pick **31 Mar 2026** in the date picker
   - Service period start: **1 Mar 2026**; service period end: **31 Mar 2026**
   - Total eligible undiscounted amount: `1450`
   - Amount paid: `1450`
   - Leave the attachment empty.

   This is a sample bill for testing, not a real invoice. Click **Create**, wait about 10 seconds and reload the request, then expand **Drawdown invoice line**. You should see a green **Ready to file in EPC** line of **$1,160.00** with no checks, and the EPC prefill (FRN 2599040739, bill date 03/31/2026, 1450.00, 1160.00). Back on the Book tab, reload: FRN 2599040739 is now in **Invoice now**, with $3,481.73 left, and Ask for extension has one fewer. Leave **Mark filed in EPC** for now; that button only records the filing in Drawdown, and a person files in EPC.

   **Testing after 28 Jan 2027?** Give the same answers with FRN `2599018125` instead (Coupland ISD, internet access, FY2025, 80% discount; USAC's invoice deadline is 25 Feb 2027, and $17,973.86 is left). It starts in **Waiting on bills**, not Ask for extension, because its extension is already granted and part of it is paid out. The line should again be a green **$1,160.00**, until 25 Feb 2027, and the FRN moves to **Invoice now**. USAC's one existing invoice line on that FRN was billed on 8 Jun 2026, so the 31 Mar 2026 bill is not flagged as already on record.

   If you raise the bill before that FRN's work item exists, the panel shows a red **not in this book** check. Once the sync has reached it, click **Read the bill again** in the panel. On the demo site this exact bill is EBOOK-1195.

Each control has an "i" next to it that explains what it does.

## Numbers to try

Any consultant number (CRN) or entity number (BEN) on USAC's record works. These are public:

| Number | Who | What you see |
|---|---|---|
| CRN `16062048` | ESC Region 12 E-Rate Consulting, Texas | About 1,190 funding requests for about 310 clients; 43 in Ask for extension on 18 Dec 2026 (42 after the sample bill), all due 28 Jan 2027. Preview counts what USAC lists today; a book that already exists also keeps the FRNs it tracks, so the two can differ by a few (1,184 and 1,192 on 18 Dec) |
| BEN `123321` | Camden City School District, New Jersey | One district's book |
| BEN `145200` | Everett School District 2, Washington | One district's book |
| BEN `123602` | New York Public Library | A library's book: 33 funding requests on 18 Dec 2026 |

The **Try a public book** buttons on the setup screen fill in the first, second and fourth. **Preview from USAC** works for any number and only reads, so you can try several. One site holds one book.

## Install and setup

**Install.** Use the install link above, choose your site and approve the scopes. Then open **Apps, Drawdown**.

**What Create the book makes**, all through Jira's own APIs:

- a company-managed Jira Service Management project with the key you chose, marked with a project property (`drawdown.book`) so Drawdown only ever changes projects it created;
- a **Paid bills** request type with a 7-question form (FRN, billed date, service period, undiscounted amount, amount paid, bill and proof of payment);
- Drawdown's four read-only fields (FRN, Invoice deadline, Remaining balance, Drawdown lane) placed on that project's own screens;
- one work item per funding request with money left, filled by the first sync. Change comments are internal notes.

Reminders are off until a Jira admin switches on **Post reminders on the daily sync** in the Setup tab.

**Portal step.** Setup attaches the Paid bills form to its request type. Jira has no API to put a request type into a portal group, so a new book starts with Paid bills "Hidden from portal". An admin shows it once: **Space settings, Request management, Request types**, the **...** menu on the **Paid bills** row, **Portal group, Edit**, tick **General**, save. On a clean second site (18 Dec 2026) the sample bill in step 9 went through the portal after this step and not before it. On the demo site both bills were raised through the JSM REST API, which does not need the step. On the portal, the customer's request shows a **Your bill** panel: whether the bill was read, the E-Rate share it became, whether the consultant has filed it, and the title of any check that holds it.

**How to remove it.** Uninstall Drawdown in **Apps, Manage apps**; that stops the daily sync and the panels, Forge deletes the app's stored data, and Drawdown's fields stop showing values. Then move the book project to trash in **Projects, the project's menu, Move to trash** (Jira keeps it for 60 days). Drawdown changes only the project it created.

**Why each scope**

| Scope | Why Drawdown needs it |
|---|---|
| `read:jira-work` | Find FRN items again by their FRN field, read Paid bills requests and their form answers |
| `write:jira-work` | Create the FRN work items, add change and reminder comments, link a bill to its FRN, assign owners |
| `manage:jira-project` | Create the book project and mark it as Drawdown's |
| `manage:jira-configuration` | Put Drawdown's fields on the book project's own screens |
| `read:jira-user` | Show owners' names and check the signed-in person's permissions before acting |
| `storage:app` | Keep the book index, FRN snapshots, bills and sync runs in Forge storage |
| `report:personal-data` | Send Atlassian a weekly list of the account IDs Drawdown stores, so it can erase closed accounts |
| `write:app-data:jira` | Set the values of Drawdown's own fields |
| `read:servicedesk-request`, `write:servicedesk-request` | Read Paid bills requests and add Drawdown's internal note to them |
| `read:requesttype:jira-service-management`, `write:requesttype:jira-service-management` | Find or create the Paid bills request type |

Egress: `https://opendata.usac.org` only, GET only. The only thing that leaves your site is the public consultant or entity number you typed. Rovo does all the language work, and every amount and date comes from code.

## Replay a real invoice

USAC publishes every approved invoice line, so you can re-enter a real one and compare. This needs the ESC Region 12 book (CRN `16062048`), because the FRN must be in your book.

1. In the book project, raise a **Paid bills** request (from the queue's **Raise a request**, or the portal link on the Setup tab).
2. Answer: FRN `2599004987`; customer billed date `1 Jul 2025`; total eligible undiscounted amount `14554.63`; amount paid `14554.63`. Leave the service period empty. The attachment is optional.
3. Open the request after a few seconds and expand **Drawdown invoice line**.

You should see **$13,099.17** at a 90% discount, which equals USAC's approved line 21071731 on invoice BEAR202612354 (Hubbard ISD), the EPC prefill (FRN, line item, bill date 07/01/2025, 14554.63, 13099.17), and an amber **Already on USAC record** check, because USAC already has this exact line. Drawdown does not count it as new money. Send the same bill twice and the second request is also flagged **Same bill sent twice**.

To see a red check, send a billed date after 30 Jun 2026 (after this FRN's service delivery deadline) or in the future: the line is left out of the prefill until a person overrides it with a note.

## Each FRN item

Open any FRN work item in the book project and expand **Drawdown deadlines**. It shows the Form 486 deadline, the invoice deadline, the last day to ask (labelled "Last day to ask, by USAC Customer Service case": EPC takes the request up to the deadline, and a Customer Service case for the 15 days after it) and the deadline if extended. Each one says whether it is USAC's date or one Drawdown worked out, whether our calculation agrees, and the 47 CFR 54.514 rule behind it. Below are the amounts, the owner, **Assign to me**, and a link to USAC's public record.

## The E-Rate desk agent in Rovo

1. Click **Ask Rovo**, open the agent list, search `E-Rate` and choose **E-Rate desk**.
2. Click a starter, for example **What money is at risk before the end of March?**

The agent calls Drawdown's `at-risk` action and quotes its figures exactly, ending with the source line ("Drawdown sync of USAC FRN Status (qdmp-ygft), <date and time> UTC"). The agent is told never to compute money or dates, and every figure it quotes comes from an action. Other starters: the deadlines for FRN 2599013994, which FRNs go in an extension request, and the invoice lines for FRN 2599040739 (after the step 9 bill). To see it weigh a choice, ask "For FRN 2599040739, should we ask for the extension now or wait for the bills?": it answers in three parts (the case for asking now, the case for waiting, where the data points) and ends "A person decides."

## MCP from your own agent

1. A site or organization admin allows Drawdown's tools in **Atlassian Administration: Apps, Sites, your site, Connected apps, Drawdown, View app details**; on the Details tab, under Tools, press **Enable tools** and confirm.
2. Add `https://mcp.atlassian.com/forge/26b8449c-ab12-445d-a66f-6c3b3386f99d` to any MCP client that takes a remote server, or this block:

   ```json
   { "mcpServers": { "drawdown": { "url": "https://mcp.atlassian.com/forge/26b8449c-ab12-445d-a66f-6c3b3386f99d" } } }
   ```

3. Sign in when the client asks and choose your site. Each tool checks that you can browse the book project before it answers. The Developers tab calls the same handler, so you can compare its answers with your client's.
4. Ask "Which funding requests in my E-Rate book need an extension request?". The tools are `at-risk`, `frn-deadlines`, `bear-lines` and `extension-batch`; all are read-only. `skill/SKILL.md` in the repository tells an agent how to use them.

We ran this on 20 Dec 2026 from a plain terminal outside Atlassian, against production 3.5.0 on the clean second site: `extension-batch` returned, under `epcRequest`, 42 funding requests for 29 clients and $1,111,568.61, ask by 28 Jan 2027, the same as **Prepare the extension request**. The script is `measure/mcp-client.mjs` (official MCP TypeScript SDK; in `measure/` run `npm i @modelcontextprotocol/sdk`, then `node mcp-client.mjs drawdown 26b8449c-ab12-445d-a66f-6c3b3386f99d extension-batch '{}'`, open the sign-in link it writes to `auth-url-drawdown.txt`, and accept). Run it from bash: Windows PowerShell 5.1 drops the inner quotes of the JSON argument. Set `BRIEF=1` for a shorter print. The printed transcript is `evidence/screenshots/12-mcp-client.txt` and the full answer is `12-mcp-client-full.json`.

Without the admin setting, the **Developers** tab runs the same handler live.

## Good to know

- A person files in EPC; Drawdown prepares and USAC's EPC stays the record.
- Past the 15-day window after a deadline, Drawdown marks the FRN **Waiver only**, the FCC waiver route.
- The daily sync runs once a day; **Sync now** on the book runs it at once.
