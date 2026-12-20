---
name: drawdown-erate-book
description: Ask an E-Rate consultant's book in Drawdown (a Jira app) which funding requests have money not invoiced yet, every deadline for one FRN, the invoice line prepared from a bill, and the FRN list for an invoice deadline extension request. Use when someone asks about E-Rate FRNs, USAC invoice deadlines, BEAR invoice lines or extension requests for a book loaded in Drawdown.
---

# Drawdown E-Rate book

Drawdown is a Jira app for E-Rate consultant firms and state coordinators. It reads a book of funded requests (FRNs) from USAC Open Data every day, tracks each one as a Jira work item, and prepares invoice lines and extension requests. A person files everything in USAC's EPC portal. Drawdown never files with USAC, and neither do you.

This skill tells an outside agent (Claude, Cursor or any MCP client) how to use Drawdown's four read-only tools.

## Connect

1. A site or organization admin allows Drawdown's tools in Atlassian Administration: Apps, Sites, the site, Connected apps, Drawdown, View app details; on the Details tab, under Tools, Enable tools.
2. Add the MCP server to the client:

   ```json
   {
     "mcpServers": {
       "drawdown": { "url": "https://mcp.atlassian.com/forge/26b8449c-ab12-445d-a66f-6c3b3386f99d" }
     }
   }
   ```

3. Sign in when the client asks and choose the Jira site that holds the book. Each tool first checks, as the signed-in person, that they can browse the book project, and refuses if not (see "A refused call" below).

On 20 Dec 2026 an outside client (the official MCP TypeScript SDK, `measure/mcp-client.mjs`) signed in, listed the four tools and called `extension-batch` on the clean test site: 42 funding requests for 29 clients, $1,111,568.61, ask by 28 Jan 2027 (`evidence/screenshots/12-mcp-client.txt`). The app's Developers tab calls the same handler, and the examples below come from it.

## Tools

All four tools read the last daily sync. None of them writes to Jira, and none calls USAC.

| Tool | Inputs | Returns |
|---|---|---|
| `at-risk` | `before` (optional, `YYYY-MM-DD`; defaults to the next 31 March) | FRNs with nothing paid out, no extension asked, USAC's invoice deadline on or before `before`, and still time to ask for the extension (deadlines that passed less than 15 days ago stay in, so a `before` up to 15 days back still answers): `frnCount`, `clientCount`, `notInvoicedYet`, up to 25 `rows` (FRN, client, BEN, funding year, service, committed, USAC deadline, days left, last day to ask for the extension, lane, work item), `moreRows`, `source` |
| `frn-deadlines` | `frn` (required, 10 digits) | Every date for one FRN: Form 486, invoice deadline, last day to ask for the extension, each with USAC's date, Drawdown's own calculation, the 47 CFR 54.514 rule and the status; the lane and why; amounts; the work item; a link to USAC's record; `source` |
| `bear-lines` | `request` (a Paid bills request key such as `EBOOK-1186`) or `frn` (10 digits) | The BEAR invoice line Drawdown prepared from that bill, or every prepared line for the FRN: status, line amount, discount rate, the fields as EPC's "Add New Invoice Line" screen asks for them, the checks (red or amber, with reasons), the workings, whether USAC already has a line for the same bill, `source` |
| `extension-batch` | none | Three groups plus `source` and `note`. `epcRequest`: `frnCount`, `clientCount`, `committed`, `askBy`, `frnListForEpc` (the comma-separated list for EPC's Invoice Deadline Date Extension Request), `byClient` (the same list per client), `moreClients`, `where`. `customerServiceCase`: the same fields for deadlines that passed less than 15 days ago. `waiverOnly`: `frnCount` and a `note` for the FRNs past every window |

Every money amount and date comes back as a finished string, for example `"$1,116,210.34"` and `"28 Jan 2027"`. When a tool cannot answer it returns `{ "error": "<one sentence>" }`.

## Rules for the agent

- Quote money amounts, dates, counts, FRN numbers and work item keys exactly as the tool returns them. Never add, round, estimate or invent a money amount or a date. If someone asks for a figure no tool returns, say Drawdown does not give it.
- USAC's published date is the one that counts. Drawdown's own calculation is shown beside it as an explanation, never as a replacement.
- When `moreRows` or `moreClients` is above 0, say how many rows were left out.
- If a tool returns an `error` field, show its sentence. If it returns no rows, say so.
- Say "not invoiced yet". Do not describe money as lost or forfeited: some projects end on purpose, and invoices in process are not public.
- End the answer with the tool's `source` line, so the reader knows which sync the figures come from.
- Whenever you show an invoice line or an FRN list, say that a person files it in EPC and that Drawdown only prepares it.
- This is not legal advice. Past the 15-day window after a deadline, the only route is an FCC waiver; say so and do not draft anything.

## Example

Question: "What money is at risk before the end of March?"

Call `at-risk` with `{}` (the next 31 March) or `{ "before": "2027-03-31" }`. On ESC Region 12's public book, synced 19 Dec 2026, the tool returned 45 funding requests for 31 clients and `"$1,165,910.34"` not invoiced yet, with 20 more rows beyond the 25 shown; the 25 rows shown are all due on 28 Jan 2027, last day to ask for the extension 12 Feb 2027 (in EPC up to 28 Jan, then through a USAC Customer Service case). A good answer gives those figures as returned, lists the largest rows, says the last day to ask for the extension, and ends with the source line: "Drawdown sync of USAC FRN Status (qdmp-ygft), 19 Dec 2026 11:21 UTC".

## Worked flow: from money at risk to the EPC paste list

A consultant asks: "What is due in January, and what do I paste into EPC?" Call the tools in this order. The figures are from ESC Region 12's book on 18 Dec 2026 (sync of 17 Dec 2026 15:28 UTC), after one sample bill (EBOOK-1195, constructed for testing) was sent on FRN 2599040739.

1. `at-risk` with `{ "before": "2027-01-31" }` returns `"frnCount": 43`, `"clientCount": 29`, `"notInvoicedYet": "$1,116,210.34"`, 25 rows and `"moreRows": 18`. Each row carries its `lane`. One row reads `"frn": "2599040739"`, `"lane": "Invoice now"`, `"lastDayToAskExtension": null`: a bill for it is in, so it needs filing, not an extension. `at-risk` counts by what USAC has paid out, so that FRN is still in the total.
2. `frn-deadlines` with `{ "frn": "2599040739" }` explains that row: `"lane": "Invoice now"`, `"why": "Bills are in and lines are ready to file in EPC."`, invoice deadline `"28 Jan 2027"` (USAC's date, our calculation agrees, 47 CFR 54.514(a)(1)), and amounts `"Committed": "$4,641.73"`, `"Prepared, not yet paid": "$1,160.00"`, `"Remaining": "$3,481.73"`. Use `bear-lines` with `{ "request": "EBOOK-1195" }` for the line itself.
3. `extension-batch` with `{}` gives the list for EPC, without the FRN that now has a bill: `epcRequest.frnCount` is `42`, `epcRequest.clientCount` `29`, `epcRequest.committed` `"$1,111,568.61"`, `epcRequest.askBy` `"28 Jan 2027"` (EPC takes the request up to the deadline), and `epcRequest.frnListForEpc`, a comma-separated string that starts `"2399017838, 2399039716, 2399039728, ..."`. `epcRequest.byClient` repeats it per client (25 shown, `epcRequest.moreClients` `4`). `waiverOnly.frnCount` says 14 funding requests are past every window, and `customerServiceCase.frnCount` is `0` until a deadline passes.
4. Answer: 43 funding requests for 29 clients with $1,116,210.34 not invoiced yet are due on 28 Jan 2027. One of them (FRN 2599040739) has a ready line to file in EPC. For the other 42, paste the FRN list into EPC's Invoice Deadline Date Extension Request by 28 Jan 2027; a person submits it there. From 29 Jan to 12 Feb 2027, ask through a USAC Customer Service case instead. End with the source line.

Do not subtract or add the totals yourself: the two figures come from two tools, and each is quoted as returned.

## A refused call

If the signed-in person cannot browse the book project, every tool returns only an `error` field and no figures:

```json
{ "error": "You need access to the EBOOK project to read this book." }
```

Show that sentence and stop. Do not retry with other inputs or guess figures. A Jira admin can give the person access to the project. (This text is the code's response in `app/src/rovo/actions.js`; the demo site has not been called by an account without access.)

## Where the numbers come from

- FRNs: USAC Open Data, FRN Status (`qdmp-ygft`), status Funded.
- Published invoice lines, for the duplicate check: USAC Open Data (`jpiu-tj8h`).
- The deadline rules: 47 CFR 54.514 as amended by 91 FR 29070 (effective 18 Jun 2026).
- How well Drawdown's own calculation agrees with USAC's dates is measured in the app's Evidence tab and in `measure/` in the repository.
