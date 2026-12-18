// The FRN panel (Jira issue context panel "Drawdown deadlines").
//
// Shown only in the book project (manifest display condition). On an FRN
// work item it answers: what is the next date, and what is it based on?
//   - the lane and the reason, then the next step;
//   - the deadline ladder, each date with who publishes it and the rule;
//   - the amounts from USAC's record.
// Every date and amount is formatted by lib/bookView.js; nothing is computed here.
import React, { useEffect, useState } from 'react';
import ForgeReconciler, { Button, Heading, Inline, Link, LoadingButton, Lozenge, SectionMessage, Spinner, Stack, Text } from '@forge/react';
import { invoke } from '@forge/bridge';
import { Info, LaneLozenge, Muted, Row, Rule, WithInfo } from './ui.jsx';

function App() {
  const [v, setV] = useState(null);
  const load = () => invoke('getFrnPanel').then(setV).catch(() => setV({ error: 'Drawdown could not load this funding request. Reload to try again.' }));
  useEffect(() => { load(); }, []);

  if (!v) return <Spinner size="small" label="Loading deadlines" />;
  if (v.error) return <SectionMessage appearance="warning"><Text>{v.error}</Text></SectionMessage>;
  if (v.kind === 'unreadBill') return <UnreadBill canAct={v.canAct} />;
  if (v.kind === 'none' || v.kind === 'other') {
    return <Muted size="medium">This work item is not a funding request in the Drawdown book.</Muted>;
  }
  if (v.kind === 'unsynced') {
    return <Muted size="medium">FRN {v.frn} has not been read from USAC yet. It appears here after the next sync.</Muted>;
  }

  return (
    <Stack space="space.200">
      <Stack space="space.075">
        <Inline space="space.100" alignBlock="center" shouldWrap>
          <LaneLozenge lane={v.lane.key} />
          {v.lane.tags.map((t) => <Lozenge key={t}>{t}</Lozenge>)}
        </Inline>
        <Text>{v.lane.reason}</Text>
      </Stack>

      {v.next && (
        <Stack space="space.050">
          <Muted>Next: {v.next.label}</Muted>
          <Inline space="space.100" alignBlock="center" shouldWrap>
            <Heading size="small" as="h3">{v.next.date}</Heading>
            <Lozenge appearance={v.next.urgency}>{v.next.daysText}</Lozenge>
          </Inline>
        </Stack>
      )}

      <Rule />
      <WithInfo k="ladder"><Heading size="xsmall" as="h3">Deadlines</Heading></WithInfo>
      {v.oldRule && <WithInfo k="oldRule"><Text size="small">{v.oldRule}</Text></WithInfo>}
      <Stack space="space.200">
        {v.ladder.map((s) => (
          <Stack key={s.step} space="space.050">
            <Inline spread="space-between" alignBlock="center" space="space.100">
              <Text weight="medium">{s.label}</Text>
              <Lozenge appearance={s.urgency}>{s.daysText}</Lozenge>
            </Inline>
            <Text>{s.date}</Text>
            <WithInfo k={s.step === 'askExtension' ? 'lastAsk' : 'usacDate'} text={s.step !== 'askExtension' && s.plain ? `${s.cite}: ${s.plain}. ${s.who === 'USAC' ? "USAC's published date counts; ours is shown to explain it." : 'Worked out by Drawdown from the rule.'}` : undefined}><Muted>{s.line}</Muted></WithInfo>
            {s.note && s.step !== 'askExtension' && <Muted>{s.note}</Muted>}
          </Stack>
        ))}
      </Stack>

      <Rule />
      <WithInfo k="amounts"><Heading size="xsmall" as="h3">Amounts</Heading></WithInfo>
      <Stack space="space.075">
        {v.amounts.map((a) => <Row key={a.label} label={a.label} value={a.value} strong={a.strong} />)}
      </Stack>
      <Muted>
        {v.entity} · BEN {v.ben} · FY{v.fy} · {v.service}{v.rate ? ` · ${v.rate} discount` : ''}{v.provider ? ` · ${v.provider}` : ''}
      </Muted>

      <Rule />
      <Owner v={v} onDone={load} />

      <Rule />
      <Stack space="space.050">
        <Muted>{v.source}</Muted>
        <WithInfo k="usacRecord"><Link href={v.usacUrl} openNewTab>USAC record for FRN {v.frn}</Link></WithInfo>
      </Stack>
    </Stack>
  );
}

// The owner (Jira assignee) who gets the reminders, the reminders already
// posted, and whether the extension request was marked prepared.
function Owner({ v, onDone }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  const assignMe = async () => {
    setBusy(true);
    const r = await invoke('assignOwner', { frns: [v.frn], me: true });
    setBusy(false);
    if (r.error || r.errors?.length) setErr(r.error || r.errors[0]);
    else { setErr(null); onDone(); }
  };
  return (
    <Stack space="space.100">
      <WithInfo k="owner"><Heading size="xsmall" as="h3">Owner and reminders</Heading></WithInfo>
      <Inline spread="space-between" alignBlock="center" space="space.100">
        <Text>{v.owner || 'Unassigned'}</Text>
        {v.canAssign && !v.ownerIsMe && (
          <WithInfo k="assignToMe"><LoadingButton spacing="compact" isLoading={busy} onClick={assignMe}>Assign to me</LoadingButton></WithInfo>
        )}
      </Inline>
      {err && <SectionMessage appearance="warning"><Text>{err}</Text></SectionMessage>}
      <Muted>{v.remindersOn ? 'Reminders are on for this book.' : 'Reminders are off for this book (Setup tab).'}</Muted>
      {v.reminders.length > 0 && (
        <Stack space="space.050">
          {v.reminders.map((r) => <Muted key={r.key}>{r.label}: {r.test ? `test run, date set to ${r.on}` : `posted ${r.on}`}</Muted>)}
        </Stack>
      )}
      {v.extensionPrepared && <Muted>Extension request marked prepared by {v.extensionPrepared.byName || 'someone'} on {v.extensionPrepared.on}.</Muted>}
    </Stack>
  );
}

// A Paid bills request Drawdown has not read yet (for example, the request
// came in before Drawdown was set up). Reading it here prepares its line;
// the invoice line panel then shows it on this request.
function UnreadBill({ canAct }) {
  const [state, setState] = useState(null);
  const read = () => {
    setState({ busy: true });
    invoke('recheckBill')
      .then((r) => setState(r?.error ? { error: r.error } : { done: r.statusLabel || 'Read' }))
      .catch(() => setState({ error: 'That did not work. Reload and try again.' }));
  };
  if (state?.done) return <Text>Line prepared: {state.done}. Reload the page to see it in the Drawdown invoice line panel.</Text>;
  return (
    <Stack space="space.150">
      <Text>This is a Paid bills request that Drawdown has not read yet.</Text>
      {canAct && <WithInfo k="readBill"><Button onClick={read} isDisabled={Boolean(state?.busy)}>{state?.busy ? 'Reading the bill' : 'Read the bill now'}</Button></WithInfo>}
      {state?.error && <SectionMessage appearance="warning"><Text>{state.error}</Text></SectionMessage>}
    </Stack>
  );
}

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
