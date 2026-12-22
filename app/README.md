# Drawdown

A Forge app for Jira and Jira Service Management. It gives an E-Rate consultant firm its whole book of funded requests (FRNs) as Jira work, sorted by what expires first, and turns district bills into invoice lines laid out for USAC's EPC portal. A person files in EPC; Drawdown prepares and reminds.

Overview, research and measured results: [../README.md](../README.md). Judges' guide: [../TESTING.md](../TESTING.md).

## What is in the app

| Module | Key | What it does |
|---|---|---|
| `jira:globalPage` | `drawdown-book` | The book (four working lanes plus Closed), Evidence, Health, Developers and Setup tabs |
| `jira:issueContext` | `drawdown-frn-panel` | "Drawdown deadlines" on FRN items: USAC's dates beside Drawdown's, the rule, amounts, owner |
| `jira:issueContext` | `drawdown-bill-panel` | "Drawdown invoice line" on Paid bills requests: the BEAR line, its checks, the EPC prefill |
| `jira:customField` x4 | `frn-number`, `invoice-deadline`, `remaining-balance`, `drawdown-lane` | Read-only fields set by the sync, searchable in JQL |
| `scheduledTrigger` | `drawdown-daily-sync` | Daily sync from USAC Open Data, change comments and optional reminders |
| `scheduledTrigger` | `drawdown-personal-data` | Weekly personal data report: the account IDs Drawdown stores go to Atlassian; closed accounts are erased from its records and changed names refreshed |
| `consumer` x2 | `drawdown-sync`, `drawdown-bills` | Chained, checkpointed sync jobs; bill reading |
| `trigger` | `drawdown-bill-created` | `avi:jira:created:issue`: a new Paid bills request is read and turned into a line |
| `rovo:agent` | `erate-desk` | "E-Rate desk", which answers only from the four actions |
| `action` x4 | `at-risk`, `frn-deadlines`, `bear-lines`, `extension-batch` | Read-only handlers over the last sync |
| `rovo:mcp` | `drawdown-mcp` | The same four actions as MCP tools, at `https://mcp.atlassian.com/forge/26b8449c-ab12-445d-a66f-6c3b3386f99d` |

Egress: `https://opendata.usac.org` only, GET only. Because the app calls USAC, it is not eligible for Runs on Atlassian. No Forge LLM is used; Rovo does all language work.

## Layout

```
src/
  index.js            handler exports
  lib/                pure engines and small Forge wrappers
    deadlines.js      47 CFR 54.514 deadline ladder, extension window, Form 486
    bear.js           BEAR line: discount, cap, split, red and amber checks
    lanes.js          lane per FRN, sort order, at-risk totals
    extension.js      batch grouping, EPC FRN list, Customer Service case draft
    evidence.js       this book's own deadline check; the measured results table
    sync.js           the chained daily sync
    setup.js          creates the book project, Paid bills request type and form
    bills.js          Paid bills request to invoice line
    reminders.js      reminder comments at 30, 14 and 7 days and on the last day to ask
    info.js           the copy behind every "i"
    ...
  resolvers/index.js  UI resolvers
  rovo/actions.js     the four action handlers (Rovo and MCP)
  frontend/           UI Kit screens: book.jsx, evidenceTab.jsx, devTab.jsx, frnPanel.jsx, billPanel.jsx
test/                 node:test unit tests over real USAC rows in test/fixtures
```

## Develop

Requirements: Node 24 (the runtime is `nodejs24.x`) and the Forge CLI, signed in with `forge login`.

```
npm install
npm test                      # unit tests, including the copy check
npx eslint src                # lint
forge lint                    # manifest check
forge deploy -e development
forge install --site <your-site>.atlassian.net --product jira -e development
```

Scope changes are major versions: deploy, then run `forge install --upgrade` on each site.

`npm run measure` re-runs the published measurements against USAC's full public data. It needs the data files in `../evidence/data/` (pulled by the Python scripts in `../evidence/`, about 250 MB) and about 6 GB of memory for the FY2021 to 2024 run. It covers the deadline, Form 486 and line-maths rows and the headline (`../measure/headline.mjs`: 9,332 requests, $178.5M, median $4,840.25). The consultant counts are `python ../measure/consultants.py`. The 122-line FY2025 replay check is a unit test in `test/bills.test.js`.

## Safety rules the code enforces

- Nothing is filed with USAC. Every invoice line and extension list says "Prefill for EPC. A person files in EPC."
- USAC's published date always wins. Drawdown's own date is shown beside it as an explanation.
- An invoice line never exceeds the FRN's remaining balance; the excess is shown as not reimbursable.
- A line that fails a red check is left out of the prefill until a person overrides it with a note.
- Past the 15-day window after a deadline, nothing is drafted; the FRN is marked for an FCC waiver.
- Setup only ever changes projects it created (marked with the `drawdown.book` project property).
- Reminders are off until a Jira admin switches them on.
- Previewing a book from USAC needs a Jira admin, runs once every 10 seconds per person and takes up to 50 entity numbers.
- The daily sync takes its lock with an atomic create-if-absent in Forge storage, so two runs never sync at once.
- The Rovo agent and MCP tools return finished strings. The agent is told never to compute a money amount or a date, so every figure it quotes comes from an action. Each action checks that the caller can browse the book project.
