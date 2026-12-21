# Drawdown

**Tagline:** E-Rate consultants run hundreds of schools' federal funding. Drawdown turns every commitment into Jira work, and prepares the invoice line.

In plain words: schools get federal discounts on internet service, but the money only arrives once an invoice reaches USAC before a deadline, and most schools leave that work to a consultant. Drawdown is the consultant's to-do list for that, built from public data, with the invoice worked out for them. Beyond the dates, Drawdown adds two steps: a paid bill becomes the invoice line ready to file, and one extension request covers all of a firm's clients at once.

**Category:** Apps for Specialized Industries. **Bonus:** Best app with Atlassian MCP.

On 18 Dec 2026 one public Texas service center had $1,116,210.34 of school internet money for 29 clients with every dollar still to invoice, all due on 28 Jan 2027. Drawdown puts that whole book in Jira, shows the last day each dollar can still be claimed, and turns paid bills into the invoice lines that claim it.

**Try it (about 5 minutes to the book and the extension request; the bill step waits for the first sync, about 10 minutes more):** install from the link at the end, type consultant number `16062048` in Setup, press **Preview from USAC**, then **Create the book**. Read the banner, press **Prepare the extension request** for the list across every client, then send the sample bill in the testing guide and watch it become a ready $1,160.00 invoice line (from 28 Jan to 25 Feb 2027 the guide uses its second sample FRN, `2599018125`). Full steps: https://github.com/usv240/drawdown/blob/main/TESTING.md

**Terms.** FRN: funding request number, one funded request. BEN: billed entity number, one school, library or consortium. CRN: consultant registration number, one consultant firm. BEAR: the form a school uses to claim its discount back after paying a bill in full (FCC Form 472). SPI: the route where the service provider invoices USAC instead. EPC: USAC's filing portal. Form 486: the form that tells USAC service has started.

## The problem

E-Rate is the US federal program that pays for internet and network gear in schools and libraries: about $2.7 billion committed a year (funding year 2025: $2.74 billion, `measure/commitments.mjs`, pulled 20 Dec 2026). Getting a commitment is only half the job. The money arrives only when someone files an invoice with USAC, the program administrator, before a hard deadline set by 47 CFR 54.514. A single 120-day extension can be asked for in USAC's EPC portal up to that date, or through a USAC Customer Service case for 15 days after it. After that, the route is an FCC waiver.

Most of this work is done by consultants, not schools. In funding year 2025, 42,080 of 52,608 funded requests (80.0%) named a consultant, and 48 consultant firms each serve 100 or more schools and libraries (`measure/consultants.py`, USAC data pulled 18 Dec 2026). USAC's August 2026 announcement names "large consulting groups managing hundreds of Billed Entity Numbers". A consultant's book is thousands of funding requests (FRNs), each with its own deadline and balance, and the bills that unlock the money sit in district business offices.

USAC itself built a deadline tool in 2026 to help applicants claim the funding committed to them before each deadline (E-Rate News Brief, 20 Aug 2026).

Here is what that looks like in USAC's public record.

> **In funding years 2021 to 2024, 9,332 E-Rate requests worth $178.5 million, at 5,050 schools, libraries and consortia that had told USAC their service had started, passed the invoice deadline without a single invoice line on USAC's public record.**

**Method.** USAC Open Data FRN Status (`qdmp-ygft`): status Funded, Form 486 approved (service confirmed started), invoice deadline plus the 15-day extension window passed by 8 Dec 2026, $0 paid out, and the FRN absent from USAC's invoice-line dataset (`jpiu-tj8h`). Cancelled requests carry $0 and are left out by construction.

**Caveats.** "Never invoiced" is not money that should have been paid: some projects were dropped on purpose, and the data cannot tell which. USAC's invoice-line data leaves out cancelled and in-process lines. The amounts are skewed (median $4,840.25; 223 requests over $100,000 hold $85.9 million, nearly half). It is about one in 22 of the 202,512 Form-486-approved requests whose deadline had passed. `measure/headline.mjs` re-runs every number in this paragraph. About half had already asked for the extension, so the deadline is one gap of two: the bills were still to reach an invoice.

It is happening now. On 18 Dec 2026, one public Texas service center, ESC Region 12 E-Rate Consulting (consultant number 16062048), had **43 funding requests for 29 clients (28 school districts and one school), $1,116,210.34 committed, every dollar still to invoice and the extension still open to ask, all due on 28 Jan 2027.** That is a public agency's public record, shown as upcoming deadlines; in-process invoices stay private to USAC, so some of these may already be on their way. It is shown to make the deadline concrete, with respect for the center and every district.

## What Drawdown does

A consultant firm types its public consultant number into Drawdown. No keys, no accounts. Two parts are new for this work: a paid bill becomes the exact invoice line USAC asks for (step 3), and one button builds the extension request for every client at once (step 4).

1. **The book.** Drawdown pulls every funded request for the firm's clients from USAC Open Data each day and shows them as Jira work, sorted by what expires first, in four working lanes plus Closed: Invoice now, Ask for extension, Waiting on bills, Waiver only. Each lane answers one question. The banner on top says the one thing to do today: "Ask for extensions on $1,116,210.34 by 28 Jan 2027".
2. **Every date with its reason.** The FRN panel shows the Form 486 deadline, the invoice deadline, the last day to ask for the extension (EPC takes the request up to the deadline; this is the last day for a USAC Customer Service case) and the extended deadline. USAC's published date always wins; Drawdown's own calculation sits beside it with the 47 CFR 54.514 rule that drives it. Where USAC leaves a date unpublished (the last day to ask for the extension), Drawdown says it worked the date out.
3. **Bills become invoice lines.** Paid bills come in through a Jira Service Management portal form, so a district business office can send one as a portal customer. Code turns it into the BEAR invoice line USAC's EPC portal asks for: discount amount in integer cents, capped at the FRN's remaining balance, with red and amber checks (billed after the service deadline, billed in the future, provider invoices this FRN, USAC already has this line). The output is a prefill laid out like EPC's "Add New Invoice Line" screen.
4. **The extension batch.** One button collects every FRN whose extension window is open with $0 paid out, as the comma-separated list EPC's extension request takes, with the same list per client to check. If a deadline passed less than 15 days ago it drafts the Customer Service case instead. Past that, it names the FCC waiver route.
5. **Owners, reminders, Rovo and MCP.** Owners are Jira assignees; reminder comments post once each, after an admin switches them on. The "E-Rate desk" agent and any MCP client ask the same four read-only tools, which return finished strings. The agent is told to take every amount and date from a tool, and every figure it quotes comes from an action.

Drawdown prefills and reminds. USAC's EPC is the record, and a person files.

**Dates.** The 43 demo deadlines all fall on 28 Jan 2027, during judging. Figures here are as of 18 Dec 2026. From 31 Dec the Ask for extension lane also holds an FRN due 1 Mar 2027 (44 FRNs, $1,141,410.34), and from 17 Jan one due 18 Mar 2027 (45, $1,165,910.34). The testing guide says how the book changes after 28 Jan.

## Measured results

The deadline, Form 486 and line-maths rows are re-run by scripts in `measure/` against USAC's full public data (`npm run measure`). The replay row is a unit test (`app/test/bills.test.js`) over the 122 FY2025 BEAR lines in a fixture. The headline and consultant figures above are re-run by `measure/headline.mjs` and `measure/consultants.py`.

| What | Result | Method |
|---|---|---|
| Invoice deadline vs USAC's published date, FY2021 to 2024 | **193,224 of 208,557 (92.6%)**; 99.6% for FY2024 without a revised decision letter | Every Funded FRN, pulled 8 Dec 2026. Latest of service delivery deadline + 120 days and decision letter + 120 days, rolled past weekends and federal holidays, + 120 days if extended. `measure/deadlines.mjs` |
| Invoice deadline vs USAC's published date, FY2025 | **51,902 of 52,608 (98.7%)**; 99.6% of the 47,071 without a revised letter | Every Funded FY2025 FRN, pulled 18 Dec 2026. Same engine |
| Form 486 deadline vs USAC's original Form 486 deadline | **201,780 of 207,637 (97.2%)**; FY2025: 50,871 of 52,244 (97.4%) | Later of service start and decision letter, + 120 days, rolled to a business day |
| Invoice line maths vs USAC's approved lines | **41,371 of 41,565 to the cent (99.5%)** | FY2024 school-filed lines (`jpiu-tj8h`). Every whole-cent line matches; USAC rounds exact half cents both ways, so Drawdown sends each one to a person. `measure/bear.mjs` |
| Date checks vs the lines USAC reduced | Of the 350 lines Drawdown's date checks hold for a person, USAC reduced or denied 249 (71%). Of the 258 lines USAC reduced for dates, Drawdown flags 142 (55%) | Same FY2024 lines |
| A real invoice replayed through the Paid bills form | **$13,099.17, equal to USAC's approved line** | Invoice BEAR202612354 (Hubbard ISD, FRN 2599004987) re-entered as request EBOOK-1186. Across all 122 FY2025 BEAR lines in ESC Region 12's book, every requested amount and all 116 approved amounts USAC left whole match |

On the demo book itself, the Evidence tab runs the same check live: Drawdown's invoice deadline equals USAC's on 1,173 of 1,192 funding requests (98.4%), and the 19 that differ are listed with their reason (5 follow a revised decision letter, 10 have an extension asked but not yet moved, 4 have another revised letter). Where we differ, the app shows USAC's date.

## USAC's tool and Drawdown

USAC published a Post-Commitment Deadline Tool in summer 2026; its News Brief announced it on 20 Aug 2026. It is good, and Drawdown uses the same public data and treats USAC's dates as the authority.

| | USAC Post-Commitment Deadline Tool | Drawdown |
|---|---|---|
| Invoice deadlines, balances, Form 486 status | Yes | Yes, synced daily into Jira fields you can search with JQL |
| Which FRNs can still get the 120-day extension | Yes | Yes |
| Last day to ask for that extension (deadline + 15 days) | Not shown | Yes, with the rule |
| Owner per funding request, reminders | No | Jira assignees; reminder comments when switched on |
| Bills in from the district | No | Jira Service Management form on a Paid bills request type |
| Invoice line worked out from a bill, capped, with checks | No | Yes, laid out for EPC |
| Extension request list across clients | No | One button, per client, ready for EPC |
| Who did what, when | No | Jira history and comments |
| Ask it in plain language or from your own agent | No | Rovo agent and MCP tools |

Funds For Learning's E-rate Manager also alerts on Form 486 and invoice deadlines for that firm's clients. Drawdown adds the step after the alert: the bill becomes an invoice line and the extension request is built across clients, inside the Jira desk a professional-services firm already runs.

## How we used Forge and Rovo

- **Forge UI Kit**: a `jira:globalPage` (Book, Evidence, Health, Developers, Setup) and two `jira:issueContext` panels, "Drawdown deadlines" on FRN items and "Drawdown invoice line" on Paid bills requests; and a `jiraServiceManagement:portalRequestDetail` panel, "Your bill", that shows the district on its own portal request whether the bill was read, the E-Rate share it became, whether the consultant has filed it, and the title of any check that holds it.
- **Forge custom fields**: FRN, Invoice deadline, Remaining balance and Drawdown lane, read-only, set by the sync, so JQL like `"Invoice deadline" < "2027-03-31"` and JSM queues work natively.
- **Scheduled trigger and Forge queues**: the daily sync runs as chained, checkpointed jobs with a lock, so a double-fired trigger still runs one sync. The first sync of ESC Region 12 created about 1,190 work items in under 11 minutes; daily runs on 9 to 17 Dec took 19 to 53 seconds (the Health tab's run records, `evidence/screenshots/7-health.jpg`). The lock is an atomic create-if-absent in Forge storage, tested with racing runs.
- **Product event trigger** (`avi:jira:created:issue`): a new Paid bills request is read through the Forms API and turned into a line within seconds.
- **Jira and JSM REST**: Setup creates the book project, Paid bills request type and form, and only changes projects it created.
- **Rovo agent** "E-Rate desk", with four actions (`at-risk`, `frn-deadlines`, `bear-lines`, `extension-batch`). Its prompt has it take every amount and date from an action and end with the action's source line. On the development site on 20 Dec 2026, asked to weigh two choices ("should we ask for the extension now or wait for the bills?"), it answered in three parts, the case for each choice and then where the data points, ending "A person decides."
- **Rovo MCP** (`rovo:mcp`): the same four tools for any MCP client, with an open `SKILL.md`. Each action checks that the calling user can browse the book project before it answers. The Developers tab runs any tool live through the same handler and shows the JSON, so an answer can be checked before any client is connected. A site admin switches on external access once in Atlassian Administration.

Rovo does all the language work; every amount and date comes from code.

**Egress.** The app reads public USAC data and sends one thing from your site: the public consultant or entity numbers you entered. It declares that one address, opendata.usac.org, GET only.

**Legal.** Drawdown prefills and reminds. USAC's EPC is the record and a person files.

**Why Specialized Industries.** This is reimbursement claims work, like healthcare billing: eligibility, a discount rate, a cap and a hard filing deadline, for a $2.7 billion-a-year federal program, run by professional-services firms.

## What is live, and what comes next

**Live on the demo site, checked 18 Dec 2026:** the book (1,192 funding requests, 312 clients, daily syncs 9 to 17 Dec with no warnings), both panels, the extension batch, Evidence, Health, Setup's preview (Jira admins only, one every 10 seconds per person), the Developers live call, a constructed sample bill (EBOOK-1195, labelled as not a real invoice) that gives a ready $1,160.00 line and moves its FRN to Invoice now, and the E-Rate desk agent, which answered "What money is at risk before the end of March?" with 45 funding requests, 31 clients and $1,165,910.34, ending with the source line. That window runs to 31 Mar 2027; asked for deadlines before 31 Jan 2027, it returns the 43 funding requests, 29 clients and $1,116,210.34 above.

**Covered by unit tests:** "Mark prepared", override with a note, "Mark filed", assigning to another person. Reminders ran against fixed dates on two items (each step posted once, and a second pass left the comments as they were) and are off on the demo book.

**Checked on a clean second site (18 Dec 2026):** installed from the public link (production 3.0.0, since updated to 3.8.0, which includes the judging-window date fixes covered by the judging-date tests in `app/test/judging-dates.test.js`), the first sync made 1,182 work items in 518 seconds with no warnings, the figures matched the demo site (43 FRNs, 29 clients, $1,116,210.34), and the sample bill went through the portal form to a green $1,160.00 line. Jira has no API to put a request type in a portal group, so an admin ticks Paid bills into a group once first; the testing guide shows where.

**Outside MCP client (20 Dec 2026):** with the tools switched on in Atlassian Administration for the clean second site, a terminal script outside Atlassian (the official MCP TypeScript SDK, `measure/mcp-client.mjs`) signed in through Atlassian's consent screen, listed the four tools and called `extension-batch` on production 3.5.0. Under `epcRequest` it returned 42 funding requests for 29 clients, $1,111,568.61, ask by 28 Jan 2027, the same figures as the Book's extension request (screenshot 2). The printed transcript is `evidence/screenshots/12-mcp-client.txt` and the full answer, every client included, is `12-mcp-client-full.json`.

**Next:** a bill sent through the portal by a customer account (so far an admin raised the bills: through the portal form on the clean second site, and through the JSM REST API on the demo site).

The app has 115 unit tests over real USAC rows: the eight in `judging-dates.test.js` check the dates and lanes a judge will see during the judging window, including the second sample FRN, `2599018125`, and others cover a copy check on every screen string, race tests for the sync lock and the preview limit, and tests that a closed account is erased from every stored record.

## Screenshots

Files in `evidence/screenshots/`, cropped to the app. Shots 2 and 3 are from the clean second site on production 3.4.0 (20 Dec 2026), after its sample bill, so 42 FRNs are in Ask for extension; the rest are from the development site on 17 and 18 Dec 2026. Shots 1 and 11 were taken on 17 Dec 2026 on an earlier version, whose banner and Next step column gave the Customer Service case date, 12 Feb 2027. On production 3.7.0 the banner and the Next step column read "by 28 Jan 2027", as in shot 2. Shot 3 shows the 15-day row's earlier label; on 3.7.0 it reads "Last day to ask, by USAC Customer Service case".

1. `1-book.jpg`: The book: 1,192 funding requests in four lanes plus Closed, and what to do today.
2. `2-extension-batch.jpg`: The extension batch: 42 FRNs for 29 clients, $1,111,568.61, ready for EPC, ask in EPC by 28 Jan 2027 (the deadline; after it, a Customer Service case until 12 Feb).
3. `3-frn-deadlines.jpg`: The FRN panel: USAC's date beside ours, with the rule.
4. `4-bill-line.jpg`: A real invoice replayed: $13,099.17, equal to USAC's approved line, flagged as already on record.
5. `5-evidence.jpg`: Evidence: our date against USAC's on this book, and why 19 differ.
6. `6-developers-live-call.jpg`: Developers: the MCP endpoint and a live `at-risk` call.
7. `7-health.jpg`: Health: every sync run, its time, rows and Jira calls.
8. `8-rovo-agent.jpg`: The E-Rate desk agent answers from the action, not its own maths.
9. `9-setup-preview.jpg`: Any book in seconds: New York Public Library (BEN 123602) previewed before anything is set up.
10. `10-constructed-bill.jpg`: A constructed sample bill (EBOOK-1195, not a real invoice) on a real FRN: ready line of $1,160.00 at 80%.
11. `11-invoice-now.jpg`: After that bill, its FRN moves to Invoice now and the banner moves to 42 FRNs, $1,111,568.61 (earlier version: the banner date there is the Customer Service case date).
12. `12-mcp-client.png`: An outside MCP client calling `extension-batch` on the clean second site (20 Dec 2026): the same 42 FRNs, 29 clients and $1,111,568.61. Rendered from the terminal output in `12-mcp-client.txt`.

## Built with

Atlassian Forge, Forge UI Kit, Jira, Jira Service Management, Rovo, Rovo MCP, Forge storage, Node.js, USAC Open Data (Socrata).

## Links

- Install (production 3.8.0; your Jira site needs Jira Service Management, and the Free plan works): https://developer.atlassian.com/console/install/26b8449c-ab12-445d-a66f-6c3b3386f99d?signature=AYABeHIiU8Ucco7qnKo4U33wp2MAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBJs0xSE%2BhhCBfD7f8GYvQyQAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDNg7FkLMl8nuxVN3WAIBEIA7xTBkkLbDbg3jJJerzX7FQPP5acWl7yb8yfQuzjyci9oX1Il%2F3Glw7RaPCqCmdnRdRr7woxXBK5oTgXEAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgHV7UpStoG8777W3EIdO25sAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMwl61nntj5bz1Bv1vAgEQgDsIcvgcW77vxE4V0uTOi8tlo7wEteyUuaHxwIwTXOVXqnKJ6NlsHtojAPkBBOhkAGEcXLfJwOC7zaiJpgAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAZsdPUc3NKu6%2FF2cfSLZkx4AAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAzidYqZyPlubvqHriICARCAO3%2Fs9kA37FPiglP2acfWPzQXUtc%2FqUGFOYFlzVsKHHItIUgX8g6tea3US7Gm6JF%2B6EAxLsE9ujVep6gPAgAAAAAMAAAQAAAAAAAAAAAAAAAAAHNLeuEZe59J6MHG5JBZ0MH%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADL5mQcSBxA44AJ9WvoCF7RboYVpCte8yT%2Fk0h5nW%2BfC%2BVq8tfUf%2BYsq5yLOyVMPmwhl%2FgFZlT4Smu0ddWabZXjMZk8%3D&product=jira
- Testing guide: https://github.com/usv240/drawdown/blob/main/TESTING.md
- Source, measurement scripts and SKILL.md: https://github.com/usv240/drawdown
- Site: https://usv240.github.io/drawdown/
- Video: (to come)
