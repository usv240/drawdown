# Drawdown

A Jira and Jira Service Management app, built on Atlassian Forge, for E-Rate consultant firms. It turns every funding commitment in a firm's book into Jira work from public USAC data, shows the reason behind every deadline date, prepares one extension request for all of a firm's clients, and turns a district's paid bill into the exact invoice line a person files in USAC's EPC portal.

Drawdown prepares and reminds. USAC's EPC is the record, and a person files.

Built for Codegeist 2026 (Apps for Specialized Industries, Best app with Atlassian MCP).

- Site: https://usv240.github.io/drawdown/
- Testing guide, with the install link: [TESTING.md](TESTING.md)
- Install: [Install Drawdown on your Jira site](https://developer.atlassian.com/console/install/26b8449c-ab12-445d-a66f-6c3b3386f99d?signature=AYABeHIiU8Ucco7qnKo4U33wp2MAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBJs0xSE%2BhhCBfD7f8GYvQyQAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDNg7FkLMl8nuxVN3WAIBEIA7xTBkkLbDbg3jJJerzX7FQPP5acWl7yb8yfQuzjyci9oX1Il%2F3Glw7RaPCqCmdnRdRr7woxXBK5oTgXEAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgHV7UpStoG8777W3EIdO25sAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMwl61nntj5bz1Bv1vAgEQgDsIcvgcW77vxE4V0uTOi8tlo7wEteyUuaHxwIwTXOVXqnKJ6NlsHtojAPkBBOhkAGEcXLfJwOC7zaiJpgAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAZsdPUc3NKu6%2FF2cfSLZkx4AAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAzidYqZyPlubvqHriICARCAO3%2Fs9kA37FPiglP2acfWPzQXUtc%2FqUGFOYFlzVsKHHItIUgX8g6tea3US7Gm6JF%2B6EAxLsE9ujVep6gPAgAAAAAMAAAQAAAAAAAAAAAAAAAAAHNLeuEZe59J6MHG5JBZ0MH%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADL5mQcSBxA44AJ9WvoCF7RboYVpCte8yT%2Fk0h5nW%2BfC%2BVq8tfUf%2BYsq5yLOyVMPmwhl%2FgFZlT4Smu0ddWabZXjMZk8%3D&product=jira)
- Demo video: https://youtu.be/7bLntzAbdnE
- Privacy: https://usv240.github.io/drawdown/#privacy
- Questions: https://github.com/usv240/drawdown/issues

## A few terms

- **E-Rate:** the US federal program that pays for internet and network gear in schools and libraries.
- **USAC:** the Universal Service Administrative Company, which runs E-Rate.
- **FRN:** funding request number, one funded request.
- **BEN** and **CRN:** the numbers for one school or library (billed entity) and one consultant firm (consultant registration).
- **EPC:** USAC's filing portal, where a person files invoices and extension requests.
- **BEAR:** the invoice a school files to get its discount back after paying a bill in full (FCC Form 472).
- **Form 486:** the form that tells USAC service has started.

## Who it is for

E-Rate consultant firms, and the school districts and libraries they serve. A firm's book is often thousands of FRNs, each with its own deadline and balance, while the bills that unlock the money sit in district business offices.

## The problem

E-Rate commits about $2.7 billion a year ($2.74 billion in funding year 2025, `measure/commitments.mjs`). The money arrives only when someone invoices USAC before a hard deadline set by [47 CFR 54.514](https://www.ecfr.gov/current/title-47/section-54.514). One 120-day extension can be asked for in EPC up to the deadline, or through a USAC Customer Service case for 15 days after it. After that, the route is an FCC waiver.

What we found in USAC's public data:

- **$178.5 million left unclaimed.** In funding years 2021 to 2024, 9,332 funded requests worth $178.5 million, at 5,050 schools, libraries and consortia that had told USAC their service had started, passed the invoice deadline with no invoice line on USAC's public record. Some projects were dropped on purpose and the data cannot say which; about half had already asked for the extension. Median $4,840.25. Script: `measure/headline.mjs`.
- **Consultants do the work.** In funding year 2025, 42,080 of 52,608 funded requests (80.0%) named a consultant, and 48 consultant firms each serve 100 or more schools and libraries. Script: `measure/consultants.py`.
- **USAC sees the same user.** Its August 2026 E-Rate News Brief names "large consulting groups managing hundreds of Billed Entity Numbers", and its 2026 [Post-Commitment Deadline Tool](https://opendata.usac.org/stories/s/E-Rate-Post-Commitment-Deadline-Tool/xzxx-in68/) shows the deadlines. It does not give an owner, read a bill or build the filing.
- **It is happening now.** On 18 Dec 2026, one public Texas service center, ESC Region 12 E-Rate Consulting (CRN 16062048), had 43 funding requests for 29 clients, $1,116,210.34, with every dollar still to invoice, all due on 28 Jan 2027. Script: `evidence/pitch.py`.

Sources: USAC Open Data [FRN Status (`qdmp-ygft`)](https://opendata.usac.org/d/qdmp-ygft) and [invoice lines (`jpiu-tj8h`)](https://opendata.usac.org/d/jpiu-tj8h).

## Features

1. **The book.** Every funded request for the firm's clients, synced from USAC Open Data each day as Jira work items, sorted by what expires first, in four lanes: Invoice now, Ask for extension, Waiting on bills, Waiver only, plus Closed. A banner says the one thing to do today.
2. **Every date with its reason.** The "Drawdown deadlines" panel on each FRN shows the Form 486 deadline, the invoice deadline, the last day to ask for the extension and the extended deadline. USAC's published date always wins; Drawdown's own date sits beside it with the 47 CFR 54.514 rule. Where USAC publishes no date, Drawdown says it worked the date out.
3. **One extension request for all clients.** One button lists every FRN that can still get the extension, as the comma-separated list EPC takes, with the same list per client. Within 15 days after a deadline it drafts the USAC Customer Service case instead; past that, it names the FCC waiver route.
4. **Paid bills become invoice lines.** A district sends its paid bill through a Paid bills form in the Jira Service Management portal. Drawdown works out the BEAR line: discount in whole cents, capped at the FRN's remaining balance, with red and amber checks for a person (billed after the service deadline, billed in the future, the provider invoices this FRN, USAC already has this line, the same bill sent twice). The "Drawdown invoice line" panel lays it out like EPC's "Add New Invoice Line" screen. The district sees a "Your bill" panel on its own portal request.
5. **Owners and reminders.** Owners are Jira assignees. Reminder comments post once each at 30, 14 and 7 days and on the last day to ask, after a Jira admin switches them on.
6. **Rovo agent and MCP.** The "E-Rate desk" agent and any MCP client call the same four read-only tools: `at-risk`, `frn-deadlines`, `bear-lines` and `extension-batch`. They return finished strings, so every amount and date comes from code. [skill/SKILL.md](skill/SKILL.md) tells an agent how to use them.
7. **Evidence, Health, Developers, Setup.** Evidence compares Drawdown's deadline with USAC's on every request in the book and gives each difference its reason. Health lists every sync run. Developers runs any tool live and shows the JSON. Setup previews any public book (by CRN or BEN) before anything is created.

## How it works

```mermaid
flowchart LR
    USAC["USAC Open Data<br/>opendata.usac.org<br/>(GET only)"]

    subgraph Forge["Drawdown on Atlassian Forge"]
        Daily["Daily scheduled trigger"] --> SyncJobs["Sync jobs<br/>(Forge queue)"]
        Created["Work item created<br/>trigger"] --> BillJobs["Bill reader<br/>(Forge queue)"]
        Store[("Forge storage<br/>book index, bills,<br/>sync runs")]
        UI["UI Kit: Drawdown page<br/>and panels"]
        Tools["Four read-only actions"]
    end

    subgraph Jira["Jira Service Management"]
        Book["Book project<br/>FRN work items<br/>and 4 custom fields"]
        Portal["Customer portal<br/>Paid bills form<br/>Your bill panel"]
    end

    Rovo["Rovo agent<br/>E-Rate desk"]
    MCP["Any MCP client<br/>via mcp.atlassian.com"]

    USAC -->|FRN status| SyncJobs
    SyncJobs --> Book
    SyncJobs --> Store
    Portal -->|new Paid bills request| Created
    USAC -->|invoice lines| BillJobs
    BillJobs --> Store
    BillJobs -->|invoice line and note| Book
    UI --- Store
    UI --- Book
    Rovo --> Tools
    MCP --> Tools
    Tools --> Store
```

- **Modules** (all in [app/manifest.yml](app/manifest.yml)): a `jira:globalPage` (Book, Evidence, Health, Developers, Setup); two `jira:issueContext` panels, "Drawdown deadlines" and "Drawdown invoice line"; a `jiraServiceManagement:portalRequestDetail` panel, "Your bill", open to portal customers; four read-only `jira:customField`s (FRN, Invoice deadline, Remaining balance, Drawdown lane), searchable with JQL.
- **Daily sync:** a `scheduledTrigger` starts chained, checkpointed jobs on a Forge queue. A lock (an atomic create-if-absent in Forge storage) means a double-fired trigger still runs one sync.
- **Bills:** a product event trigger (`avi:jira:created:issue`) sends each new Paid bills request to a second queue, which reads the form through the Jira Forms API, checks USAC's invoice lines and writes the line.
- **Rovo and MCP:** a `rovo:agent` with four `action`s, and a `rovo:mcp` server with the same four as tools. Each action checks that the caller can browse the book project.
- **Setup** creates the book project, the Paid bills request type and its form through Jira and JSM REST, and only changes projects it created (marked with the `drawdown.book` project property).
- **Privacy:** a weekly personal data report, so closed accounts are erased.
- **Egress:** `https://opendata.usac.org` only, GET only. The only thing sent is the public consultant or entity number you entered. No Forge LLM; Rovo does the language work.

## Install and test

Follow [TESTING.md](TESTING.md). In short:

1. [Install Drawdown](https://developer.atlassian.com/console/install/26b8449c-ab12-445d-a66f-6c3b3386f99d?signature=AYABeHIiU8Ucco7qnKo4U33wp2MAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBJs0xSE%2BhhCBfD7f8GYvQyQAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDNg7FkLMl8nuxVN3WAIBEIA7xTBkkLbDbg3jJJerzX7FQPP5acWl7yb8yfQuzjyci9oX1Il%2F3Glw7RaPCqCmdnRdRr7woxXBK5oTgXEAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgHV7UpStoG8777W3EIdO25sAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMwl61nntj5bz1Bv1vAgEQgDsIcvgcW77vxE4V0uTOi8tlo7wEteyUuaHxwIwTXOVXqnKJ6NlsHtojAPkBBOhkAGEcXLfJwOC7zaiJpgAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAZsdPUc3NKu6%2FF2cfSLZkx4AAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAzidYqZyPlubvqHriICARCAO3%2Fs9kA37FPiglP2acfWPzQXUtc%2FqUGFOYFlzVsKHHItIUgX8g6tea3US7Gm6JF%2B6EAxLsE9ujVep6gPAgAAAAAMAAAQAAAAAAAAAAAAAAAAAHNLeuEZe59J6MHG5JBZ0MH%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADL5mQcSBxA44AJ9WvoCF7RboYVpCte8yT%2Fk0h5nW%2BfC%2BVq8tfUf%2BYsq5yLOyVMPmwhl%2FgFZlT4Smu0ddWabZXjMZk8%3D&product=jira) on a Jira Cloud site with Jira Service Management (the Free plan works; Rovo is needed only for the agent).
2. Open **Apps, Drawdown**. In Setup, type consultant number `16062048`, press **Preview from USAC**, then **Create the book**.
3. Read the banner, press **Prepare the extension request**, and open Evidence and Developers.
4. Show Paid bills in the portal once (Jira has no API for this step; TESTING.md shows where), then send the sample bill in TESTING.md and watch it become a ready $1,160.00 line.

The 43 demo deadlines fall on 28 Jan 2027, during judging. TESTING.md says what changes after that date and gives a second sample FRN.

To work on the code, see [app/README.md](app/README.md): `npm install` and `npm test` in `app/`.

## Measured results

The scripts in `measure/` re-run these figures against USAC's full public data. The deadline and line-maths scripts import the same engines the app ships, so the figures are the app's own.

| What | Result | Script |
|---|---|---|
| Invoice deadline vs USAC's published date, FY2025 | 51,902 of 52,608 (98.7%) | `measure/deadlines.mjs` |
| Invoice deadline vs USAC's published date, FY2021 to 2024 | 193,224 of 208,557 (92.6%) | `measure/deadlines.mjs` |
| Form 486 deadline vs USAC's original date | 201,780 of 207,637 (97.2%) | `measure/deadlines.mjs` |
| Invoice line maths vs USAC's approved FY2024 lines | 41,371 of 41,565 to the cent (99.5%); every whole-cent line matches, and exact half cents go to a person | `measure/bear.mjs` |
| A real invoice replayed through the Paid bills form | $13,099.17, equal to USAC's approved line | Invoice BEAR202612354, FRN 2599004987 |
| The rule the engine encodes is still the rule in force | Checked against the official eCFR API | `measure/ecfr.mjs` |

To re-run them: `evidence/pull.py` and `evidence/pull25.py` pull the funded requests into `evidence/data/`, and `evidence/inv.py` pulls the invoice lines (about 300 MB in all, not in this repository). Then run `npm run measure` in `app/`. `measure/bear.mjs` also needs the FY2024 invoice line file `evidence/bear24.json` (USAC dataset `jpiu-tj8h`, 18 MB, not included).

The outside MCP call used `measure/mcp-client.mjs` (official MCP TypeScript SDK). Its transcript is [evidence/screenshots/12-mcp-client.txt](evidence/screenshots/12-mcp-client.txt).

## Screenshots

In [evidence/screenshots/](evidence/screenshots/). Shots 2 and 3 are from the clean second site after its sample bill; the rest are from the development site.

1. [The book](evidence/screenshots/1-book.jpg): four lanes plus Closed, and what to do today.
2. [The extension batch](evidence/screenshots/2-extension-batch.jpg): 42 FRNs for 29 clients, $1,111,568.61, ready for EPC.
3. [The FRN panel](evidence/screenshots/3-frn-deadlines.jpg): USAC's date beside Drawdown's, with the rule.
4. [A real invoice replayed](evidence/screenshots/4-bill-line.jpg): $13,099.17, flagged as already on USAC's record.
5. [Evidence](evidence/screenshots/5-evidence.jpg): Drawdown's date against USAC's on this book.
6. [Developers](evidence/screenshots/6-developers-live-call.jpg): the MCP endpoint and a live call.
7. [Health](evidence/screenshots/7-health.jpg): every sync run.
8. [The E-Rate desk agent](evidence/screenshots/8-rovo-agent.jpg): answers from the action.
9. [Setup preview](evidence/screenshots/9-setup-preview.jpg): any public book before setup.
10. [A constructed sample bill](evidence/screenshots/10-constructed-bill.jpg): a ready $1,160.00 line (not a real invoice).
11. [Invoice now](evidence/screenshots/11-invoice-now.jpg): after that bill, its FRN moves to Invoice now.
12. [An outside MCP client](evidence/screenshots/12-mcp-client.png): the same 42 FRNs, 29 clients and $1,111,568.61.

## What is in this repository

| Folder | What it holds |
|---|---|
| `app/` | The Forge app: manifest, source and unit tests. See [app/README.md](app/README.md). |
| `measure/` | Scripts that re-run the published figures, and the outside MCP client. |
| `evidence/` | The scripts that pulled USAC's data, one small data file, and the screenshots. |
| `skill/` | [SKILL.md](skill/SKILL.md) for agents using Drawdown's tools. |
| `site/` | The public one-page site. |

## Data

Everything Drawdown reads is public USAC Open Data. The demo book is one public Texas service center's public record, shown as upcoming deadlines; in-process invoices stay private to USAC, so some may already be on their way. The sample bill is constructed for testing and labelled as such.

## License

MIT, as declared in [app/package.json](app/package.json).
