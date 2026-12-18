// Background entry points: the daily scheduled trigger and the sync queue.
import { startSync, runSyncJob } from './lib/sync.js';
import { onIssueCreated, runBillJob } from './lib/bills.js';
import { runPersonalDataReport } from './lib/privacyReport.js';

// Scheduled trigger (daily). Forge may fire it twice; the sync lock and
// idempotent phases make a second run harmless.
export async function dailySync() {
  const r = await startSync({ reason: 'scheduled' });
  console.log('Drawdown daily sync', JSON.stringify(r));
}

// Queue consumer: one job of a sync run (see lib/sync.js).
export async function syncConsumer(event) {
  await runSyncJob(event.body.runId);
}

// Product trigger: a work item was created. Paid bills requests in the book
// project are queued for the bill reader (see lib/bills.js).
export async function billCreated(event) {
  await onIssueCreated(event);
}

// Queue consumer: read one Paid bills request and prepare its line.
export async function billConsumer(event) {
  await runBillJob(event.body);
}

// Scheduled trigger (weekly): report the account IDs Drawdown stores, erase
// closed accounts and refresh changed names (see lib/privacyReport.js).
// The log line carries counts only.
export async function personalDataReport() {
  const r = await runPersonalDataReport();
  console.log('Drawdown personal data report', JSON.stringify(r));
}
