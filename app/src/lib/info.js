// The "i" registry: one plain explanation for every control and feature.
//
// Every <Info k="..."> in the screens reads its text from here, and a test
// fails if a screen uses a key that has no entry. Plain line first; the rule
// or method after it.
export const INFO = {
  // Book screen
  bookSource: 'Drawdown reads the public USAC Open Data FRN Status dataset (qdmp-ygft) once a day and on demand. Nothing is typed in by hand.',
  syncNow: 'Reads the book from USAC now, then creates or updates one Jira work item per funding request. Safe to run any time: items are never created twice.',
  finding: 'Funding requests with $0 paid out, no extension asked, and USAC\'s invoice deadline within the window or passed less than 15 days ago. 47 CFR 54.514(b) allows one 120-day extension if asked by then.',
  openLane: 'Shows the funding requests behind this figure.',
  lanes: 'Each funding request sits in exactly one lane, worked out from USAC\'s data each sync. The lane is also on the work item, as the Drawdown lane field.',
  'lane.invoiceNow': 'Bills are in and their invoice lines are ready to file in EPC.',
  'lane.askExtension': 'Nothing paid out and the invoice deadline is close or just passed. Ask USAC for the one 120-day extension.',
  'lane.waitingOnBills': 'Money is left and no bills are ready yet. When reminders are on, the owner gets one 30, 14 and 7 days before the deadline.',
  'lane.waiverOnly': 'Past the deadline and the 15-day window with nothing paid out. Only an FCC waiver can help now.',
  'lane.closed': 'The deadline passed after some money was paid out. Shown for the record; no work needed.',
  filterClient: 'Show one client (school, district or library), by its entity number.',
  filterYear: 'Show one E-Rate funding year. Funding year 2026 runs from 1 July 2026 to 30 June 2027.',
  filterOwner: 'Show funding requests by the Jira assignee of their work item.',
  filterText: 'Find a funding request by the start of its FRN, or a client by name.',
  clearFilters: 'Removes every filter in this lane.',
  colDeadline: 'USAC\'s published invoice deadline. USAC\'s date always counts; the work item shows our own calculation beside it.',
  colRemaining: 'Committed amount minus what USAC has paid out, from USAC\'s record. Exact to the cent.',
  colItem: 'Opens the Jira work item for this funding request.',
  portalGroup: "Clients send paid bills through the book's customer portal. Jira creates the Paid bills form hidden from that portal, and its API cannot change that, so a Jira admin ticks one box once. Check again reads Jira's setting and hides this message when it is done.",
  firmFromUsac: "USAC's FRN Status records name the consultant firm next to its consultant number. Drawdown takes the most common spelling there and keeps no contact email. Type over it to use another name.",
  progress:'A first sync creates about two work items a second, in chained background jobs. The book above is complete before the items finish.',
  exportCsv: "Shows these rows as CSV text to copy into a .csv file. Every field is quoted, and a cell starting with = + - or @ gets a leading apostrophe so a spreadsheet never runs it as a formula. Money is in dollars without a sign; dates are YYYY-MM-DD.",
  assignOwner: "Sets the Jira assignee on this client's funding requests, as you, so Jira's own permissions apply. The owner is the person Drawdown's reminders mention.",
  // Extension batch
  prepareBatch: "Collects every funding request in this lane into one extension request for USAC's EPC portal, grouped per client so you can check it. Drawdown prepares; a person files.",
  batchList: "Paste this list into EPC's Invoice Deadline Date Extension Request. USAC: FRNs must be separated by commas, and one consultant request can cover many clients and funding years.",
  batchCheck: "The same funding requests per client, with the last day to ask. Remove any FRN in EPC that you do not want extended.",
  batchCase: "For a deadline that passed less than 15 days ago, USAC takes the request through a Customer Service case in EPC. This window exists for deadlines on or after 18 Jun 2026 (91 FR 29070). Drawdown drafts the text from USAC's data; a person sends it.",
  batchWaiver: "Past the 15-day window, or past an extended deadline, no extension can be asked. Only the FCC can waive the deadline, so these are never in the batch.",
  markPrepared: "Records your name and today's date on every funding request in this batch, so the team knows the request is in hand. It sends nothing to USAC.",
  // Reminders and owners
  reminders: "When on, the daily sync comments on each funding request and mentions its owner 30, 14 and 7 days before USAC's deadline and on the last day to ask for the extension. Each step is posted once. Steps that passed before you switched it on are skipped.",
  owner: "The owner is the work item's Jira assignee. Reminders mention the owner; with no owner they still post and say so.",
  assignToMe: "Makes you the Jira assignee of this funding request, so its reminders mention you.",
  // Health
  health: 'Every sync run: when it started, how long it took, what it read from USAC and what it changed in Jira.',
  refreshHealth: 'Reads the latest run records again.',
  personalData: 'Drawdown stores the Jira account ID and name of people who own a funding request, mark a line or start a sync. Once a week it reports those IDs to Atlassian. When an account is closed, Drawdown erases its ID and name from its records; when a name changes, it refreshes the name.',
  // Evidence
  evidenceBook: "Our invoice deadline, worked out from 47 CFR 54.514, against the date USAC publishes, on every funding request in this book. USAC's date always counts; this shows where our explanation of it holds.",
  evidenceReasons: 'For each funding request where the dates differ, the most likely reason. Some reasons are not in USAC\'s open data, so they are named, not worked out.',
  evidenceMeasured: 'The same deadline and invoice line engines, run on every funded request and approved invoice line in USAC Open Data. The method sits beside each figure.',
  // Developers
  devConnect: "Drawdown's four actions are also tools on Atlassian's MCP server. An admin allows them once; each person signs in as themselves.",
  devTools: 'Each tool reads the last sync and returns finished strings, so an agent copies figures instead of computing them. None of them writes anything.',
  devLive: 'Runs one tool on this site, as you, through the same handler the MCP server and the Rovo agent use.',
  devRun: 'Calls the chosen tool now and shows the request and the response as JSON.',
  // Setup
  setupWhat: 'Drawdown turns an E-Rate consultant\'s book into Jira work: one work item per funding request, with USAC\'s deadlines, the money left and the next step.',
  bookNumber: 'A consultant registration number (CRN) loads every entity that consultant works for. Entity numbers (BENs) load just those schools, districts or libraries.',
  preset: 'Loads a real, public book from USAC Open Data so you can see Drawdown with real numbers.',
  preview: 'Reads this book from USAC now and shows what Drawdown would track. Creates nothing. Jira admins only, one preview every 10 seconds.',
  projectKey: 'The key of the Jira service project Drawdown creates for the book, for example EBOOK. It must not be in use.',
  consultantName: 'Your firm\'s name, used in the extension request text Drawdown drafts.',
  createBook: 'Creates the book project, its Paid bills request type and form, puts Drawdown\'s fields on its screens, then starts the first sync. Needs a Jira admin.',
  rerunSetup: 'Checks the project, request type, form and fields again and fills any gap. Changes nothing that is already right.',
  // FRN panel
  ladder: 'Every date that matters for this funding request, soonest first, with the rule behind it.',
  usacDate: 'USAC publishes this date. Ours is worked out from the rule and shown beside it; when they differ, USAC\'s date counts.',
  lastAsk: 'USAC does not publish this date. It is the deadline plus 15 days, not moved for weekends, so it is never later than the real limit.',
  amounts: 'From USAC\'s record at the last sync. Prepared is the discount on bills Drawdown has turned into invoice lines that USAC has not paid yet.',
  oldRule: 'The 15-day window after the deadline was added to 47 CFR 54.514(b) by 91 FR 29070 (published 19 May 2026, in force 18 Jun 2026). Before that, the one extension had to be asked for before the deadline.',
  usacRecord: 'Opens this funding request\'s row in USAC Open Data.',
  readBill: 'Reads the answers on this Paid bills form now and prepares its invoice line. It writes Drawdown\'s own record only; nothing goes to USAC.',
  // Bill panel
  billActions: "Mark filed records your name and the date once a person has filed the line in EPC; it sends nothing to USAC. Override keeps a red line in the prefill with your note. Read again re-reads the form answers.",
  billLine: 'The discount on this bill: the undiscounted amount times the FRN\'s discount rate, to the cent, never more than is left on the FRN. A BEAR invoice (FCC Form 472) line asks USAC for this amount.',
  billChecks: 'Red checks keep the line out of the EPC prefill until a person overrides with a note. Amber checks are worth a look; the line stays in.',
  billPrefill: 'The fields of EPC\'s "Add New Invoice Line" screen, in the order EPC asks for them. Choose the FRN line item in EPC. A person files the line; Drawdown never files.',
  billCounted: 'Prepared money is subtracted from what is left on the FRN until USAC pays it out, so two bills can never claim the same dollars. A line USAC already shows for the same date and amount is not counted.',
  billOverride: 'The note and your name are kept with the line. Use it when you know something USAC\'s open data does not show yet, such as an approved extension.',
  billPublished: 'Invoice lines USAC has processed for this FRN, from USAC Open Data (jpiu-tj8h). Drawdown compares each bill with them to catch a bill that is already invoiced.',
};

export function info(key) {
  return INFO[key] || null;
}
