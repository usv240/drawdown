// The book screen (Jira global page "Drawdown").
//
// It answers one question first: which money in this consultant's book needs
// action, and what is the first thing to do? So the order is:
//   1. the title row: whose book, where the data comes from, Sync now;
//   2. the finding: money with nothing paid out and no extension asked,
//      with the button that opens those funding requests;
//   3. the lanes, one question each, and the table for the chosen lane.
// Health (sync runs) and Setup sit in their own tabs.
//
// Every figure arrives formatted from the resolver (lib/bookView.js); this
// file does no money or date maths.
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import ForgeReconciler, {
  Box, Button, ButtonGroup, CodeBlock, DynamicTable, EmptyState, Heading, Inline, Label, Link, LoadingButton,
  Lozenge, Modal, ModalBody, ModalFooter, ModalHeader, ModalTitle, ModalTransition, ProgressBar,
  SectionMessage, SectionMessageAction, Select, Spinner, Stack, Tab, TabList, TabPanel, Tabs, Text,
  Textfield, Toggle, UserPicker, xcss,
} from '@forge/react';
import { invoke } from '@forge/bridge';
import { Info, LANE_LABEL, LaneLozenge, Muted, Panel, WithInfo } from './ui.jsx';
import { LANE_QUESTIONS, applyFilters } from '../lib/bookView.js';
import { Evidence } from './evidenceTab.jsx';
import { Developers } from './devTab.jsx';

// "1 client", "312 clients".
const count = (n, word) => `${Number(n).toLocaleString('en-US')} ${word}${n === 1 ? '' : 's'}`;

const LANES = ['invoiceNow', 'askExtension', 'waitingOnBills', 'waiverOnly', 'closed'];
const PRESETS = [
  { label: 'ESC Region 12 (consultant)', crn: '16062048' },
  { label: 'Camden City School District', bens: '123321' },
  { label: 'New York Public Library', bens: '123602' },
];

const pageStyle = xcss({ paddingBlock: 'space.300', paddingInline: 'space.400', maxWidth: '1440px' });

function App() {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [tab, setTab] = useState(0);
  const [lane, setLane] = useState(null);
  const [batchOpen, setBatchOpen] = useState(false);

  const load = useCallback(async () => {
    try {
      const d = await invoke('getBook');
      if (d.error) setError(d.error);
      else { setError(null); setData(d); }
    } catch (e) {
      setError('Drawdown could not load the book. Reload the page to try again.');
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  // Open on the most urgent lane that has work in it.
  useEffect(() => {
    if (!data?.lanes || lane) return;
    const first = ['invoiceNow', 'askExtension', 'waitingOnBills', 'waiverOnly'].find((k) => data.lanes[k]?.count > 0);
    setLane(first || 'waitingOnBills');
  }, [data, lane]);

  if (error) {
    return (
      <Box xcss={pageStyle}>
        <SectionMessage appearance="error" title="The book could not be shown">
          <Text>{error}</Text>
        </SectionMessage>
      </Box>
    );
  }
  if (!data) return <Box xcss={pageStyle}><LoadingBook /></Box>;
  if (data.state === 'setup') {
    return (
      <Box xcss={pageStyle}>
        <FirstRun canAdmin={data.canAdmin} onDone={load} />
      </Box>
    );
  }

  return (
    <Box xcss={pageStyle}>
      <Stack space="space.300">
        <TitleRow data={data} onSynced={load} />
        <SyncProgress initial={data.run} onFinished={load} />
        {data.canAdmin && data.book.billsHidden && <PortalNotice book={data.book} onFixed={load} />}
        <Tabs id="drawdown-tabs" selected={tab} onChange={setTab}>
          <TabList>
            <Tab>Book</Tab>
            <Tab>Evidence</Tab>
            <Tab>Health</Tab>
            <Tab>Developers</Tab>
            <Tab>Setup</Tab>
          </TabList>
          <TabPanel>
            <Box xcss={xcss({ paddingBlockStart: 'space.300', width: '100%' })}>
              <Stack space="space.300">
                {data.state === 'first-sync'
                  ? <EmptyState header="The first sync is reading the book" description="The lanes appear here as soon as USAC's records are read, usually within two minutes. Jira work items are created after that." />
                  : (
                    <>
                      <Finding finding={data.finding} laneOpen={lane === 'askExtension'} onOpen={() => setLane('askExtension')} />
                      <LaneBar lanes={data.lanes} lane={lane} onChange={setLane} onPrepare={() => setBatchOpen(true)} />
                      {lane && <LaneTable key={lane} lane={lane} total={data.lanes[lane]} projectKey={data.book.projectKey} />}
                      <ModalTransition>
                        {batchOpen && <ExtensionBatch onClose={() => setBatchOpen(false)} />}
                      </ModalTransition>
                    </>
                  )}
              </Stack>
            </Box>
          </TabPanel>
          <TabPanel>
            <Box xcss={xcss({ paddingBlockStart: 'space.300', width: '100%' })}>
              {tab === 1 && <Evidence />}
            </Box>
          </TabPanel>
          <TabPanel>
            <Box xcss={xcss({ paddingBlockStart: 'space.300', width: '100%' })}>
              <Health />
            </Box>
          </TabPanel>
          <TabPanel>
            <Box xcss={xcss({ paddingBlockStart: 'space.300', width: '100%' })}>
              <Developers />
            </Box>
          </TabPanel>
          <TabPanel>
            <Box xcss={xcss({ paddingBlockStart: 'space.300', width: '100%' })}>
              <SetupTab data={data} onDone={load} />
            </Box>
          </TabPanel>
        </Tabs>
        <StackStrip />
      </Stack>
    </Box>
  );
}

// ---------------------------------------------------------------------------

function LoadingBook() {
  return (
    <Inline space="space.100" alignBlock="center">
      <Spinner size="medium" label="Loading the book" />
      <Text color="color.text.subtle">Loading the book</Text>
    </Inline>
  );
}

function TitleRow({ data, onSynced }) {
  const b = data.book;
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const who = b.consultantName || (b.crn ? `Consultant ${b.crn}` : `${b.benCount} entities`);
  const scope = b.crn ? `CRN ${b.crn}` : `${b.benCount} entity numbers`;
  const sync = async () => {
    setBusy(true);
    const r = await invoke('syncNow');
    setBusy(false);
    setMsg(r.error || null);
    if (!r.error) onSynced();
  };
  return (
    <Stack space="space.100">
      <Inline spread="space-between" alignBlock="start" shouldWrap space="space.200">
        <Stack space="space.050">
          <Heading size="large" as="h1">E-Rate book: {who}</Heading>
          <WithInfo k="bookSource">
            <Muted size="medium">
              {scope} · {count(b.tracked, 'funding request')} for {count(b.entities, 'client')} · USAC data read {b.syncedOn || 'not yet'} · project {b.projectKey}
            </Muted>
          </WithInfo>
        </Stack>
        {data.canAdmin && (
          <WithInfo k="syncNow">
            <LoadingButton appearance="default" iconBefore="refresh" isLoading={busy} onClick={sync}>Sync now</LoadingButton>
          </WithInfo>
        )}
      </Inline>
      {msg && <SectionMessage appearance="warning"><Text>{msg}</Text></SectionMessage>}
    </Stack>
  );
}

// Jira leaves the Paid bills request type hidden from the portal, and only a
// Jira admin can show it (there is no API for it). Until then a client who
// opens the form gets "Couldn't send request", so say so on the first screen
// an admin sees, with the exact clicks, rather than only in Setup's log.
function PortalNotice({ book, onFixed }) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const check = async () => {
    setBusy(true);
    const r = await invoke('checkBillsPortal');
    setBusy(false);
    if (r.error) setMsg(r.error);
    else if (r.inPortalGroup) { setMsg(null); onFixed(); }
    else setMsg('Paid bills is still outside every portal group.');
  };
  return (
    <SectionMessage
      appearance="warning"
      title="Clients cannot send paid bills yet"
      actions={[
        <SectionMessageAction key="open" href={`/jira/servicedesk/projects/${book.projectKey}/settings/request-types`}>Open request types</SectionMessageAction>,
        <SectionMessageAction key="check" onClick={check}>{busy ? 'Checking' : 'Check again'}</SectionMessageAction>,
      ]}
    >
      <Stack space="space.050">
        <WithInfo k="portalGroup"><Text>Jira creates the Paid bills form hidden from the portal, and only a Jira admin can show it.</Text></WithInfo>
        <Text>{book.portalGroupSteps}</Text>
        {msg && <Text color="color.text.subtle">{msg}</Text>}
      </Stack>
    </SectionMessage>
  );
}

// While a sync runs, poll its record every 4 seconds and show where it is.
// Each time the run moves to a new phase, reload the book as well: the book
// index is written at the end of the first phase, so on a first sync the
// lanes appear as soon as USAC's records are read, not only when every work
// item has been created several minutes later.
function SyncProgress({ initial, onFinished }) {
  const [run, setRun] = useState(initial);
  useEffect(() => { setRun(initial); }, [initial?.id, initial?.state]);
  useEffect(() => {
    if (!run?.active) return undefined;
    let lastPhase = run.phase;
    const t = setInterval(async () => {
      const r = await invoke('getRun');
      if (r.run) {
        setRun(r.run);
        if (!r.run.active) { clearInterval(t); onFinished(); return; }
        if (r.run.phase !== lastPhase) { lastPhase = r.run.phase; onFinished(); }
      }
    }, 4000);
    return () => clearInterval(t);
  }, [run?.active, run?.id]);
  if (!run?.active) return null;
  return (
    <Panel>
      <Inline spread="space-between" alignBlock="center">
        <WithInfo k="progress"><Text weight="medium">Sync running: {run.phaseText}</Text></WithInfo>
        <Muted>Started {run.startedAt ? new Date(run.startedAt).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }) : ''}</Muted>
      </Inline>
      <ProgressBar value={run.progress} ariaLabel={`Sync progress: ${run.phaseText}`} />
    </Panel>
  );
}

function Finding({ finding, laneOpen, onOpen }) {
  if (!finding) {
    return (
      <SectionMessage appearance="success" title="No extension requests needed right now">
        <Text>Every funding request with a deadline in the window has money paid out or an extension already granted.</Text>
      </SectionMessage>
    );
  }
  return (
    <SectionMessage
      appearance="warning"
      title={finding.title}
      actions={laneOpen ? [] : [
        <SectionMessageAction key="open" onClick={onOpen}>Open these {finding.count} funding requests</SectionMessageAction>,
      ]}
    >
      <Stack space="space.050">
        <WithInfo k="finding"><Text>{finding.sentence}</Text></WithInfo>
        {finding.pastCount > 0 && <Text>{finding.pastCount} of them already passed; those go through a USAC Customer Service case instead of EPC.</Text>}
      </Stack>
    </SectionMessage>
  );
}

function LaneBar({ lanes, lane, onChange, onPrepare }) {
  return (
    <Stack space="space.100">
      <Inline space="space.100" alignBlock="center" shouldWrap>
        <ButtonGroup label="Lanes">
          {LANES.map((k) => (
            <Button key={k} isSelected={lane === k} onClick={() => onChange(k)}>
              {LANE_LABEL[k]} {lanes[k]?.count.toLocaleString('en-US')}
            </Button>
          ))}
        </ButtonGroup>
        <Info k="lanes" />
      </Inline>
      {lane && (
        <Inline space="space.100" alignBlock="center" shouldWrap>
          <Text weight="medium">{LANE_QUESTIONS[lane]}</Text>
          <Info k={`lane.${lane}`} />
          <Muted size="medium">{lanes[lane].count.toLocaleString('en-US')} {lanes[lane].count === 1 ? 'funding request' : 'funding requests'} · {lanes[lane].remaining} left</Muted>
          {lane === 'askExtension' && lanes[lane].count > 0 && (
            <WithInfo k="prepareBatch"><Button appearance="primary" onClick={onPrepare}>Prepare the extension request</Button></WithInfo>
          )}
        </Inline>
      )}
    </Stack>
  );
}

const HEAD = {
  cells: [
    { key: 'deadline', content: <WithInfo k="colDeadline"><Text weight="medium">Invoice deadline</Text></WithInfo>, isSortable: true, width: 14 },
    { key: 'client', content: 'Client', isSortable: true, width: 24 },
    { key: 'frn', content: <WithInfo k="colItem"><Text weight="medium">Funding request</Text></WithInfo>, width: 22 },
    { key: 'remaining', content: <WithInfo k="colRemaining"><Text weight="medium">Remaining</Text></WithInfo>, isSortable: true, width: 12 },
    { key: 'owner', content: 'Owner', isSortable: true, width: 10 },
    { key: 'next', content: 'Next step', width: 18 },
  ],
};

function LaneTable({ lane, total, projectKey }) {
  const [res, setRes] = useState(null);
  const [filters, setFilters] = useState({ ben: null, fy: null, owner: null, text: '' });
  const [clearCount, setClearCount] = useState(0);
  useEffect(() => {
    let live = true;
    invoke('getLane', { lane }).then((r) => { if (live) setRes(r); });
    return () => { live = false; };
  }, [lane]);

  const rows = useMemo(() => (res?.rows ? applyFilters(res.rows, filters) : []), [res, filters]);
  const set = (k) => (opt) => setFilters((f) => ({ ...f, [k]: opt ? opt.value : null }));
  const any = filters.ben || filters.fy || filters.owner || filters.text;

  if (res?.error) return <SectionMessage appearance="error"><Text>{res.error}</Text></SectionMessage>;

  const tableRows = rows.map((r) => ({
    key: r.frn,
    cells: [
      {
        key: r.deadlineIso || '9999',
        content: (
          <Stack space="space.050">
            <Text>{r.deadline}</Text>
            <Inline><Lozenge appearance={r.urgency}>{r.daysText}</Lozenge></Inline>
          </Stack>
        ),
      },
      {
        key: r.entity,
        content: (
          <Stack space="space.025">
            <Text weight="medium">{r.entity}</Text>
            <Muted>BEN {r.ben} · FY{r.fy}</Muted>
          </Stack>
        ),
      },
      {
        key: r.frn,
        content: (
          <Stack space="space.025">
            {r.issueKey ? <Link href={`/browse/${r.issueKey}`}>FRN {r.frn}</Link> : <Text>FRN {r.frn}</Text>}
            <Muted>{r.service}{r.mode === 'SPI' ? ' · provider invoices' : r.mode === 'BEAR' ? ' · BEAR' : ''}</Muted>
            {r.extension && <Inline><Lozenge appearance="success">extension granted</Lozenge></Inline>}
          </Stack>
        ),
      },
      {
        key: r.remainingCents,
        content: (
          <Stack space="space.025">
            <Text weight="medium" align="end">{r.remaining}</Text>
            <Text size="small" color="color.text.subtle" align="end">{r.paidPct ? `${r.paidPct}% paid out` : 'nothing paid out'}</Text>
          </Stack>
        ),
      },
      { key: r.owner || '~', content: <Text color={r.owner ? 'color.text' : 'color.text.subtle'}>{r.owner || 'Unassigned'}</Text> },
      { content: <Text size="small">{r.step}</Text> },
    ],
  }));

  const opts = res?.filters || { clients: [], years: [], owners: [] };
  const pick = (list, v) => list.find((o) => o.value === v) || null;
  return (
    <Stack space="space.200">
      <Inline space="space.200" alignBlock="end" shouldWrap>
        <FilterField id="f-client" label="Client" k="filterClient" width="280px">
          <Select inputId="f-client" placeholder={res ? (opts.clients.length === 1 ? '1 client' : `All ${opts.clients.length} clients`) : "All clients"} options={opts.clients} value={pick(opts.clients, filters.ben)} onChange={set('ben')} isClearable isLoading={!res} />
        </FilterField>
        <FilterField id="f-year" label="Funding year" k="filterYear" width="160px">
          <Select inputId="f-year" placeholder="All years" options={opts.years} value={pick(opts.years, filters.fy)} onChange={set('fy')} isClearable isLoading={!res} />
        </FilterField>
        <FilterField id="f-owner" label="Owner" k="filterOwner" width="200px">
          <Select inputId="f-owner" placeholder="Everyone" options={opts.owners} value={pick(opts.owners, filters.owner)} onChange={set('owner')} isClearable isLoading={!res} />
        </FilterField>
        <FilterField id="f-text" label="Find" k="filterText" width="220px">
          {/* Uncontrolled: a controlled field drops keystrokes across the UI Kit bridge. Clear filters remounts it. */}
          <Textfield key={`find-${clearCount}`} id="f-text" placeholder="FRN or client name" onChange={(e) => setFilters((f) => ({ ...f, text: e.target.value }))} />
        </FilterField>
        {any && (
          <WithInfo k="clearFilters">
            <Button appearance="subtle" onClick={() => { setFilters({ ben: null, fy: null, owner: null, text: '' }); setClearCount((n) => n + 1); }}>Clear filters</Button>
          </WithInfo>
        )}
      </Inline>
      <Inline space="space.200" alignBlock="center" shouldWrap>
        {res && any && <Muted size="medium">Showing {rows.length.toLocaleString('en-US')} of {res.rows.length.toLocaleString('en-US')}</Muted>}
        {res && <ExportButton payload={{ kind: 'lane', lane, filters }} label={any ? 'Export these rows as CSV' : 'Export this lane as CSV'} />}
      </Inline>
      {res && filters.ben && rows.length > 0 && (
        <AssignClient key={filters.ben} frns={rows.map((r) => r.frn)} client={pick(opts.clients, filters.ben)?.label || ''} onDone={() => invoke('getLane', { lane }).then(setRes)} />
      )}
      <DynamicTable
        label={`${LANE_LABEL[lane]}: ${total?.count ?? ''} ${total?.count === 1 ? 'funding request' : 'funding requests'} in project ${projectKey}`}
        head={HEAD}
        rows={tableRows}
        rowsPerPage={20}
        isLoading={!res}
        emptyView={any ? 'No funding requests match these filters.' : `No funding requests are in ${LANE_LABEL[lane]} today.`}
      />
    </Stack>
  );
}

function FilterField({ id, label, k, width, children }) {
  return (
    <Box xcss={xcss({ width })}>
      <Stack space="space.050">
        <Inline space="space.050" alignBlock="center">
          <Label labelFor={id}>{label}</Label>
          <Info k={k} />
        </Inline>
        {children}
      </Stack>
    </Box>
  );
}

// ---------------------------------------------------------------------------
// Health: the last sync runs.

const STATE_APPEARANCE = { done: 'success', failed: 'removed', skipped: 'default', running: 'inprogress', continuing: 'inprogress', queued: 'new' };
const STATE_LABEL = { done: 'Done', failed: 'Stopped', skipped: 'Skipped', running: 'Running', continuing: 'Running', queued: 'Queued' };

function Health() {
  const [res, setRes] = useState(null);
  const load = () => invoke('getRuns').then(setRes);
  useEffect(() => { load(); }, []);
  // While the newest run is still going, refresh every 5 seconds so its row
  // shows the live phase and counts; stop as soon as it ends.
  const liveRun = res?.runs?.[0]?.active;
  useEffect(() => {
    if (!liveRun) return undefined;
    const t = setInterval(load, 5000);
    return () => clearInterval(t);
  }, [liveRun]);
  if (res?.error) return <SectionMessage appearance="error"><Text>{res.error}</Text></SectionMessage>;
  const runs = res?.runs || [];
  const last = runs.find((r) => r.state === 'done');
  return (
    <Stack space="space.200">
      <Inline spread="space-between" alignBlock="center" shouldWrap>
        <WithInfo k="health">
          <Heading size="small" as="h2">Sync runs</Heading>
        </WithInfo>
        <Inline space="space.100" alignBlock="center">
          <ExportButton payload={{ kind: 'runs' }} label="Export as CSV" />
          <WithInfo k="refreshHealth"><Button appearance="subtle" iconBefore="refresh" onClick={load}>Refresh</Button></WithInfo>
        </Inline>
      </Inline>
      <Muted size="medium">
        {res?.schedule || 'Daily'}. {last ? `Last complete run read ${last.usacRows?.toLocaleString('en-US')} USAC rows in ${(last.usacMs / 1000).toFixed(1)} s and finished in ${last.seconds} s.` : ''}
      </Muted>
      <DynamicTable
        label="The last 15 sync runs"
        isLoading={!res}
        head={{ cells: [
          { key: 'start', content: 'Started' }, { key: 'why', content: 'Started by' }, { key: 'state', content: 'Result' },
          { key: 'took', content: 'Took' }, { key: 'usac', content: 'USAC rows' }, { key: 'created', content: 'Created' },
          { key: 'updated', content: 'Updated' }, { key: 'comments', content: 'Comments' }, { key: 'calls', content: 'Jira calls' },
          { key: 'errors', content: 'Warnings' },
        ] }}
        rows={runs.map((r) => ({
          key: r.id,
          cells: [
            { content: <Text>{r.startedAt ? new Date(r.startedAt).toLocaleString('en-US', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : ''}</Text> },
            { content: <Text>{{ scheduled: 'Daily schedule', manual: 'Sync now', setup: 'Setup' }[r.reason] || r.reason}</Text> },
            { content: <Lozenge appearance={STATE_APPEARANCE[r.state] || 'default'}>{STATE_LABEL[r.state] || r.state}</Lozenge> },
            { content: <Text>{r.seconds !== null ? `${r.seconds} s` : '-'}</Text> },
            { content: <Text>{r.usacRows !== null ? r.usacRows.toLocaleString('en-US') : '-'}</Text> },
            { content: <Text>{r.created.toLocaleString('en-US')}</Text> },
            { content: <Text>{r.updated.toLocaleString('en-US')}</Text> },
            { content: <Text>{r.comments}</Text> },
            { content: <Text>{r.jiraCalls}{r.retries ? ` (${r.retries} retried)` : ''}</Text> },
            { content: r.errors.length ? <Text size="small">{r.errors[0]}{r.errors.length > 1 ? ` (+${r.errors.length - 1})` : ''}</Text> : <Text color="color.text.subtle">0</Text> },
          ],
        }))}
        emptyView="No sync has run yet."
      />
      {res?.personalData ? <WithInfo k="personalData"><Muted size="medium">{res.personalData}</Muted></WithInfo> : null}
    </Stack>
  );
}

// ---------------------------------------------------------------------------
// Setup: first run, and the Setup tab once the book exists.

// Fields are uncontrolled (UI Kit drops keystrokes on controlled fields);
// a preset fills them by remounting them with new default values.
function BookNumberForm({ value, onChange }) {
  const [version, setVersion] = useState(0);
  return (
    <Stack space="space.150">
      <Inline space="space.200" alignBlock="end" shouldWrap>
        <FilterField id="s-crn" label="Consultant number (CRN)" k="bookNumber" width="240px">
          <Textfield key={`crn-${version}`} id="s-crn" placeholder="for example 16062048" defaultValue={value.crn} onChange={(e) => onChange({ ...value, crn: e.target.value })} />
        </FilterField>
        <Text>or</Text>
        <FilterField id="s-bens" label="Entity numbers (BENs)" k="bookNumber" width="320px">
          <Textfield key={`bens-${version}`} id="s-bens" placeholder="for example 123321, 145200" defaultValue={value.bens} onChange={(e) => onChange({ ...value, bens: e.target.value })} />
        </FilterField>
      </Inline>
      {value.crn.trim() && value.bens.trim() && <Muted>Both are filled in; Drawdown uses the consultant number.</Muted>}
      <Inline space="space.100" alignBlock="center" shouldWrap>
        <Muted size="medium">Try a public book:</Muted>
        {PRESETS.map((p) => (
          <Button key={p.label} appearance="subtle" spacing="compact" onClick={() => { onChange({ crn: p.crn || '', bens: p.bens || '' }); setVersion((n) => n + 1); }}>{p.label}</Button>
        ))}
        <Info k="preset" />
      </Inline>
    </Stack>
  );
}

function PreviewResult({ p }) {
  if (!p) return null;
  if (p.error) return <SectionMessage appearance="warning"><Text>{p.error}</Text></SectionMessage>;
  return (
    <Panel>
      <Text weight="semibold">
        {count(p.tracked, 'funding request')} to track for {count(p.entities, 'client')}, {p.remaining} left to invoice.
      </Text>
      <Inline space="space.100" shouldWrap>
        {LANES.map((k) => (
          <Inline key={k} space="space.050" alignBlock="center">
            <LaneLozenge lane={k} />
            <Text>{p.lanes[k].count.toLocaleString('en-US')}</Text>
          </Inline>
        ))}
      </Inline>
      {p.finding && <Text>{p.finding.sentence}</Text>}
      <Muted>
        Read {p.usacRows.toLocaleString('en-US')} rows from USAC Open Data in {p.seconds} s. Creating the work items takes about {p.minutes} minute{p.minutes === 1 ? '' : 's'}; the book shows before they finish.
      </Muted>
    </Panel>
  );
}

function usePreview() {
  const [value, setValue] = useState({ crn: '', bens: '' });
  const [p, setP] = useState(null);
  const [busy, setBusy] = useState(false);
  const run = async () => {
    setBusy(true);
    setP(await invoke('previewBook', value));
    setBusy(false);
  };
  return { value, setValue: (v) => { setValue(v); setP(null); }, p, busy, run, ready: Boolean(value.crn.trim() || value.bens.trim()) };
}

// What setup said when it stopped. A site without Jira Service Management is
// not a failure of Drawdown: the resolver marks it with code "NEEDS_JSM", and
// the screen shows a calm note with the way forward instead of Jira's text.
function SetupStopped({ result, title }) {
  if (!result?.error) return null;
  if (result.code === 'NEEDS_JSM') {
    return (
      <SectionMessage
        appearance="information"
        title="Add Jira Service Management first"
        actions={[<SectionMessageAction key="admin" href="https://admin.atlassian.com">Open Atlassian Administration</SectionMessageAction>]}
      >
        <Text>{result.error}</Text>
      </SectionMessage>
    );
  }
  return <SectionMessage appearance="error" title={title}><Text>{result.error}</Text></SectionMessage>;
}

function FirstRun({ canAdmin, onDone }) {
  const pv = usePreview();
  const [key, setKey] = useState('EBOOK');
  const [firm, setFirm] = useState('');
  const [firmTyped, setFirmTyped] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  // Fill the firm's name from USAC's record after a preview, unless the
  // person has typed one; they can still change it.
  const usacFirm = pv.p?.consultantName || '';
  useEffect(() => { if (usacFirm && !firmTyped) setFirm(usacFirm); }, [usacFirm]);
  const create = async () => {
    setBusy(true);
    const r = await invoke('setupBook', { ...pv.value, projectKey: key.trim().toUpperCase(), consultantName: firm.trim() });
    setBusy(false);
    setResult(r);
    if (!r.error) onDone();
  };
  return (
    <Stack space="space.400">
      <Stack space="space.100">
        <Heading size="large" as="h1">Connect your E-Rate book</Heading>
        <Box xcss={xcss({ maxWidth: '720px' })}>
          <Stack space="space.100">
            <Text>Drawdown turns your E-Rate book into Jira work: one work item per funding request, with USAC's invoice deadline, the money left and the next step.</Text>
            <Text>It reads USAC's public data every day, puts the requests that need an extension at the top, and reminds each owner before a deadline.</Text>
            <Text>Drawdown prepares; a person files in USAC's EPC portal.</Text>
          </Stack>
        </Box>
      </Stack>
      <Stack space="space.200">
        <Heading size="small" as="h2">Whose book?</Heading>
        <BookNumberForm value={pv.value} onChange={pv.setValue} />
        {!canAdmin && <Muted>Previewing and creating the book need a Jira admin.</Muted>}
        <Inline>
          <WithInfo k="preview">
            <LoadingButton appearance={pv.p && !pv.p.error ? 'default' : 'primary'} isLoading={pv.busy} isDisabled={!pv.ready || !canAdmin} onClick={pv.run}>Preview from USAC</LoadingButton>
          </WithInfo>
        </Inline>
        <PreviewResult p={pv.p} />
      </Stack>
      {pv.p && !pv.p.error && (
        <Stack space="space.200">
          <Heading size="small" as="h2">Create the book in Jira</Heading>
          {!canAdmin && (
            <SectionMessage appearance="information"><Text>Creating the book needs a Jira admin. Share this page with your admin.</Text></SectionMessage>
          )}
          <Inline space="space.200" alignBlock="end" shouldWrap>
            <FilterField id="s-key" label="Project key" k="projectKey" width="160px">
              <Textfield id="s-key" defaultValue={key} onChange={(e) => setKey(e.target.value)} />
            </FilterField>
            <FilterField id="s-firm" label="Your firm's name" k="consultantName" width="320px">
              <Textfield id="s-firm" value={firm} placeholder="for example ESC Region 12 E-Rate Consulting" onChange={(e) => { setFirm(e.target.value); setFirmTyped(true); }} />
            </FilterField>
            <WithInfo k="createBook">
              <LoadingButton appearance="primary" isLoading={busy} isDisabled={!canAdmin} onClick={create}>Create the book</LoadingButton>
            </WithInfo>
          </Inline>
          {usacFirm && !firmTyped && <WithInfo k="firmFromUsac"><Muted>The firm's name is filled from USAC's record for this consultant number. Change it if you like.</Muted></WithInfo>}
          <SetupStopped result={result} title="The book was not created" />
        </Stack>
      )}
      <StackStrip />
    </Stack>
  );
}

function SetupTab({ data, onDone }) {
  const b = data.book;
  const pv = usePreview();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const recheck = async () => {
    setBusy(true);
    const r = await invoke('setupBook', { crn: b.crn, bens: [], projectKey: b.projectKey, consultantName: b.consultantName });
    setBusy(false);
    setResult(r);
    if (!r.error) onDone();
  };
  return (
    <Stack space="space.400">
      <Stack space="space.150">
        <Heading size="small" as="h2">This site's book</Heading>
        <Panel>
          <Inline space="space.300" shouldWrap>
            <Stack space="space.025"><Muted>Project</Muted><Link href={`/jira/servicedesk/projects/${b.projectKey}`}>{b.projectKey}</Link></Stack>
            <Stack space="space.025"><Muted>Book</Muted><Text>{b.crn ? `Consultant ${b.crn}` : `${b.benCount} entity numbers`}</Text></Stack>
            <Stack space="space.025"><Muted>Firm name</Muted><Text>{b.consultantName || 'Not set'}</Text></Stack>
            <Stack space="space.025"><Muted>Extension window</Muted><Text>{b.windowDays} days</Text></Stack>
            <Stack space="space.025"><Muted>Paid bills form</Muted><Link href={`/servicedesk/customer/portal/${b.serviceDeskId}/create/${b.billsRequestTypeId}`} openNewTab>Open in the portal</Link></Stack>
          </Inline>
        </Panel>
        {data.canAdmin && (
          <Inline>
            <WithInfo k="rerunSetup">
              <LoadingButton isLoading={busy} onClick={recheck}>Check setup again</LoadingButton>
            </WithInfo>
          </Inline>
        )}
        {result && (result.error
          ? <SetupStopped result={result} />
          : <SectionMessage appearance="success" title="Setup checked"><Stack space="space.050">{result.log.map((l) => <Text key={l}>{l}</Text>)}</Stack></SectionMessage>)}
      </Stack>
      <RemindersSwitch reminders={b.reminders} canAdmin={data.canAdmin} onDone={onDone} />
      <Stack space="space.150">
        <Heading size="small" as="h2">Preview any book from USAC</Heading>
        <Muted size="medium">Type any consultant or entity number to see what Drawdown would track. Nothing is created. Jira admins only; one preview every 10 seconds, up to 50 entity numbers.</Muted>
        <BookNumberForm value={pv.value} onChange={pv.setValue} />
        <Inline>
          <WithInfo k="preview">
            <LoadingButton isLoading={pv.busy} isDisabled={!pv.ready || !data.canAdmin} onClick={pv.run}>Preview from USAC</LoadingButton>
          </WithInfo>
        </Inline>
        <PreviewResult p={pv.p} />
      </Stack>
    </Stack>
  );
}

// ---------------------------------------------------------------------------
// The extension batch: every FRN whose window is open, as EPC takes it.

function ExtensionBatch({ onClose }) {
  const [b, setB] = useState(null);
  const [busy, setBusy] = useState(false);
  const [marked, setMarked] = useState(null);
  const load = () => invoke('getExtensionBatch').then(setB).catch(() => setB({ error: 'Drawdown could not build the batch. Try again.' }));
  useEffect(() => { load(); }, []);
  const mark = async () => {
    setBusy(true);
    const r = await invoke('markExtensionPrepared');
    setBusy(false);
    setMarked(r);
    if (!r.error) load();
  };
  const clientRows = (groups) => groups.map((g) => ({
    key: g.ben,
    cells: [
      { content: <Stack space="space.025"><Text weight="medium">{g.entity}</Text><Muted>BEN {g.ben}</Muted></Stack> },
      { content: <Text>{g.frnList}</Text> },
      { content: <Text align="end">{g.committed}</Text> },
      { content: <Text>{g.lastAsk || ''}</Text> },
      { content: g.preparedCount ? <Lozenge appearance="success">prepared</Lozenge> : <Muted>not yet</Muted> },
    ],
  }));
  const head = { cells: [
    { key: 'client', content: 'Client', width: 30 }, { key: 'frns', content: 'FRNs', width: 34 },
    { key: 'money', content: 'Committed', width: 14 }, { key: 'ask', content: 'Ask by', width: 12 }, { key: 'state', content: 'Status', width: 10 },
  ] };
  return (
    <Modal onClose={onClose} width="x-large" label="Extension request">
      <ModalHeader><ModalTitle>Prepare the invoice deadline extension request</ModalTitle></ModalHeader>
      <ModalBody>
        {!b && <LoadingBook />}
        {b?.error && <SectionMessage appearance="error"><Text>{b.error}</Text></SectionMessage>}
        {b && !b.error && (
          <Stack space="space.300">
            <SectionMessage appearance="information">
              <Text>{b.notice} Drawdown never files with USAC. Figures are from USAC's record read {b.syncedOn || 'at the last sync'}.</Text>
            </SectionMessage>

            <Stack space="space.150">
              <WithInfo k="batchList"><Heading size="small" as="h2">FRN list for EPC: {b.epc.frnCount} funding requests for {b.epc.clientCount} clients, {b.epc.committed} committed</Heading></WithInfo>
              {b.epc.frnCount === 0
                ? <Muted size="medium">No funding request needs an EPC extension request today.</Muted>
                : (
                  <>
                    <Text>{b.epc.where}{b.epc.askBy ? ` Ask by ${b.epc.askBy}.` : ''}</Text>
                    <CodeBlock text={b.epc.frnList} language="text" showLineNumbers={false} shouldWrapLongLines />
                    <WithInfo k="batchCheck"><Text weight="medium">Check per client before pasting</Text></WithInfo>
                    <DynamicTable label="FRNs per client for the EPC request" head={head} rows={clientRows(b.epc.groups)} rowsPerPage={10} />
                  </>
                )}
            </Stack>

            <Stack space="space.150">
              <WithInfo k="batchCase"><Heading size="small" as="h2">Customer Service case: {b.customerServiceCase.frnCount} funding requests</Heading></WithInfo>
              {b.customerServiceCase.draft
                ? (
                  <>
                    <Text>{b.customerServiceCase.where} This is a draft: a person reads it, then sends it from EPC.</Text>
                    <CodeBlock text={b.customerServiceCase.draft} language="text" showLineNumbers={false} shouldWrapLongLines />
                    <DynamicTable label="FRNs per client for the Customer Service case" head={head} rows={clientRows(b.customerServiceCase.groups)} rowsPerPage={10} />
                  </>
                )
                : <Muted size="medium">No funding request is past its deadline and still inside the 15-day window, so there is no case to draft today. The window exists for deadlines on or after 18 Jun 2026.</Muted>}
            </Stack>

            {b.waiverOnly.note && <WithInfo k="batchWaiver"><Muted size="medium">{b.waiverOnly.note}</Muted></WithInfo>}
            {b.prepared.last && <Muted size="medium">Last marked prepared by {b.prepared.last.byName || 'someone'} on {b.prepared.last.on} ({b.prepared.count} of {b.epc.frnCount + b.customerServiceCase.frnCount} funding requests).</Muted>}
            {marked?.error && <SectionMessage appearance="warning"><Text>{marked.error}</Text></SectionMessage>}
            {marked && !marked.error && <SectionMessage appearance="success"><Text>Marked {marked.marked} funding requests as prepared, with your name and today's date.</Text></SectionMessage>}
            <Link href={b.source} openNewTab>USAC: invoice deadline extensions</Link>
          </Stack>
        )}
      </ModalBody>
      <ModalFooter>
        {b && !b.error && <ExportButton payload={{ kind: 'batch' }} label="Export as CSV" />}
        {b && !b.error && b.canAct && (b.epc.frnCount + b.customerServiceCase.frnCount) > 0 && (
          <WithInfo k="markPrepared"><LoadingButton isLoading={busy} onClick={mark}>Mark prepared</LoadingButton></WithInfo>
        )}
        <Button appearance="primary" onClick={onClose}>Close</Button>
      </ModalFooter>
    </Modal>
  );
}

// ---------------------------------------------------------------------------
// CSV export. UI Kit cannot save a file, so the CSV text is shown to copy
// into a .csv file; fields are quoted and formula-guarded (lib/csv.js).

function ExportButton({ payload, label }) {
  const [res, setRes] = useState(null);
  const [busy, setBusy] = useState(false);
  const open = async () => {
    setBusy(true);
    setRes(await invoke('exportCsv', payload));
    setBusy(false);
  };
  return (
    <>
      <WithInfo k="exportCsv"><LoadingButton appearance="subtle" iconBefore="download" isLoading={busy} onClick={open}>{label}</LoadingButton></WithInfo>
      <ModalTransition>
        {res && (
          <Modal onClose={() => setRes(null)} width="x-large" label="CSV export">
            <ModalHeader><ModalTitle>{res.error ? 'Export not ready' : res.fileName}</ModalTitle></ModalHeader>
            <ModalBody>
              {res.error
                ? <SectionMessage appearance="error"><Text>{res.error}</Text></SectionMessage>
                : (
                  <Stack space="space.150">
                    <Text>{res.rows.toLocaleString('en-US')} row{res.rows === 1 ? '' : 's'} and a header. Copy the text into a file named {res.fileName}, then open it in a spreadsheet.</Text>
                    <CodeBlock text={res.csv} language="text" showLineNumbers={false} />
                  </Stack>
                )}
            </ModalBody>
            <ModalFooter><Button appearance="primary" onClick={() => setRes(null)}>Close</Button></ModalFooter>
          </Modal>
        )}
      </ModalTransition>
    </>
  );
}

// ---------------------------------------------------------------------------
// Owners: assign one client's funding requests to a person (Jira assignee).

function AssignClient({ frns, client, onDone }) {
  const [who, setWho] = useState(null);
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState(null);
  const go = async (payload) => {
    setBusy(true);
    const r = await invoke('assignOwner', { frns, ...payload });
    setBusy(false);
    setRes(r);
    if (!r.error) onDone();
  };
  return (
    <Panel>
      <WithInfo k="assignOwner"><Text weight="medium">Owner for {client}: {frns.length} funding request{frns.length === 1 ? '' : 's'}</Text></WithInfo>
      <Inline space="space.200" alignBlock="end" shouldWrap>
        <Box xcss={xcss({ width: '280px' })}>
          <UserPicker name="owner" label="Person" placeholder="Choose a person" onChange={(u) => setWho(u?.id || null)} />
        </Box>
        <LoadingButton isLoading={busy} isDisabled={!who} onClick={() => go({ accountId: who })}>Assign</LoadingButton>
        <Button appearance="subtle" isDisabled={busy} onClick={() => go({ me: true })}>Assign to me</Button>
      </Inline>
      {res?.error && <SectionMessage appearance="warning"><Text>{res.error}</Text></SectionMessage>}
      {res && !res.error && <Text>Assigned {res.assigned} to {res.owner}.{res.errors.length ? ` Not assigned: ${res.errors.join('; ')}.` : ''}</Text>}
    </Panel>
  );
}

// ---------------------------------------------------------------------------
// Reminders: off until an admin switches them on.

function RemindersSwitch({ reminders, canAdmin, onDone }) {
  const [state, setState] = useState(reminders || { on: false });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  const flip = async () => {
    setBusy(true);
    const r = await invoke('setReminders', { on: !state.on });
    setBusy(false);
    if (r.error) setErr(r.error);
    else { setErr(null); setState(r); onDone(); }
  };
  return (
    <Stack space="space.150">
      <Heading size="small" as="h2">Reminders</Heading>
      <Inline space="space.100" alignBlock="center">
        <Toggle id="reminders-on" isChecked={Boolean(state.on)} isDisabled={!canAdmin || busy} onChange={flip} />
        <Label labelFor="reminders-on">Post reminders on the daily sync</Label>
        <Info k="reminders" />
      </Inline>
      <Muted size="medium">
        {state.on
          ? `On since ${state.since}. Each owner gets a comment 30, 14 and 7 days before USAC's deadline and on the last day to ask for the extension, once per step.`
          : 'Off. No reminder comments are posted until a Jira admin switches this on.'}
      </Muted>
      {err && <SectionMessage appearance="warning"><Text>{err}</Text></SectionMessage>}
    </Stack>
  );
}

// The stack strip in the page footer: what Drawdown is built on.
function StackStrip() {
  return (
    <Muted>
      Built on Atlassian Forge (UI Kit, Jira custom fields, scheduled trigger, async events, Forge storage), Jira Service Management forms, Rovo, and USAC Open Data. Drawdown prepares; a person files in EPC.
    </Muted>
  );
}

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
