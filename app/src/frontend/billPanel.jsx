// The bill panel (Jira issue context panel "Drawdown invoice line").
//
// Shown on Paid bills requests that Drawdown has read (the request carries
// the drawdown.bill issue property). It answers: what line goes into EPC,
// can it be filed, and what should a person look at first?
//   - the status and the line amount;
//   - the checks, red ones first, each with the reason in plain words;
//   - the EPC prefill, field by field, in the order EPC asks for them;
//   - how the amount was worked out;
//   - a person's actions: mark filed, override a red check with a note,
//     read the bill again.
// Every amount and date is formatted by lib/billView.js; nothing is computed here.
import React, { useEffect, useRef, useState } from 'react';
import ForgeReconciler, { Button, ButtonGroup, Code, Heading, Inline, Link, Lozenge, SectionMessage, Spinner, Stack, Text, TextArea } from '@forge/react';
import { invoke } from '@forge/bridge';
import { Info, Muted, Row, Rule, WithInfo } from './ui.jsx';

function App() {
  const [v, setV] = useState(null);
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState(null);
  const [overriding, setOverriding] = useState(false);
  // The note is kept outside React state: a controlled field over the bridge
  // can drop keystrokes, so the field stays uncontrolled.
  const note = useRef('');

  useEffect(() => {
    invoke('getBillPanel').then(setV).catch(() => setV({ error: 'Drawdown could not load this bill. Reload to try again.' }));
  }, []);

  // Run one action and show its result, or its error, in place.
  const act = (name, payload, label) => {
    setBusy(label);
    setError(null);
    invoke(name, payload)
      .then((r) => {
        if (r?.error) setError(r.error);
        else { setV(r); setOverriding(false); note.current = ''; }
      })
      .catch(() => setError('That did not work. Reload and try again.'))
      .finally(() => setBusy(null));
  };

  if (!v) return <Spinner size="small" label="Loading the invoice line" />;
  if (v.error) return <SectionMessage appearance="warning"><Text>{v.error}</Text></SectionMessage>;

  if (v.kind === 'pending') {
    return (
      <Stack space="space.150">
        <Text>Drawdown has not read this bill yet. It usually takes a few seconds after the request is sent.</Text>
        {v.canAct && <WithInfo k="readBill"><Button onClick={() => act('recheckBill', {}, 'read')} isDisabled={Boolean(busy)}>{busy ? 'Reading the bill' : 'Read the bill now'}</Button></WithInfo>}
        {error && <SectionMessage appearance="warning"><Text>{error}</Text></SectionMessage>}
      </Stack>
    );
  }

  const reds = (v.checks || []).filter((c) => c.level === 'red');
  const ambers = (v.checks || []).filter((c) => c.level !== 'red');

  return (
    <Stack space="space.200">
      {/* Status and the line amount */}
      <Stack space="space.075">
        <Inline space="space.100" alignBlock="center" shouldWrap>
          <Lozenge appearance={v.statusAppearance} isBold>{v.statusLabel}</Lozenge>
          {v.rate && <Muted>{v.rate} discount</Muted>}
        </Inline>
        {v.headline && (
          <WithInfo k="billLine">
            <Heading size="medium" as="h3">{v.headline}</Heading>
          </WithInfo>
        )}
        {v.headline && <Muted size="medium">{v.headlineText}</Muted>}
        <Text>
          {v.entity ? `${v.entity} · ` : ''}FRN {v.frn}
          {v.frnKey ? ' · ' : ''}
          {v.frnKey && <Link href={`/browse/${v.frnKey}`}>{v.frnKey}</Link>}
        </Text>
      </Stack>

      {v.status === 'unreadable' && (
        <SectionMessage appearance="warning" title="The form answers are not a bill yet">
          <Stack space="space.050">{v.problems.map((p) => <Text key={p}>{p}</Text>)}</Stack>
        </SectionMessage>
      )}

      {/* Checks: red first, then amber */}
      {(reds.length > 0 || ambers.length > 0) && (
        <Stack space="space.150">
          <WithInfo k="billChecks"><Heading size="xsmall" as="h4">Checks</Heading></WithInfo>
          {[...reds, ...ambers].map((c) => (
            <Stack key={c.title + c.message} space="space.050">
              <Inline space="space.100" alignBlock="center" shouldWrap>
                <Lozenge appearance={c.appearance}>{c.levelText}</Lozenge>
                <Text weight="medium">{c.title}</Text>
              </Inline>
              <Text>{c.message}</Text>
            </Stack>
          ))}
        </Stack>
      )}

      {/* The EPC prefill */}
      {v.prefill && (
        <Stack space="space.150">
          <Rule />
          <WithInfo k="billPrefill"><Heading size="xsmall" as="h4">EPC invoice line</Heading></WithInfo>
          <Stack space="space.100">
            {v.prefill.map((f) => (
              <Inline key={f.label} spread="space-between" alignBlock="center" space="space.200">
                <Text color="color.text.subtle">{f.label}</Text>
                <Code>{f.value}</Code>
              </Inline>
            ))}
          </Stack>
          <Muted>{v.notice}</Muted>
        </Stack>
      )}

      {/* How the amount was worked out */}
      {v.amounts?.length > 0 && (
        <Stack space="space.100">
          <Rule />
          <WithInfo k="billLine"><Heading size="xsmall" as="h4">How the line is worked out</Heading></WithInfo>
          <Stack space="space.075">
            {v.amounts.map((a) => <Row key={a.label} label={a.label} value={a.value} strong={a.label === 'Line amount'} />)}
          </Stack>
          <WithInfo k="billCounted"><Muted>{v.countedText}</Muted></WithInfo>
        </Stack>
      )}

      {/* What people decided */}
      {v.override && (
        <SectionMessage appearance="information" title={`Overridden by ${v.override.by} on ${v.override.on}`}>
          <Text>{v.override.note}</Text>
        </SectionMessage>
      )}
      {v.filed && <Muted size="medium">Marked filed in EPC by {v.filed.by} on {v.filed.on}. The next sync shows when USAC pays it out.</Muted>}

      {/* Actions */}
      {v.canAct && (
        <Stack space="space.150">
          <Rule />
          {overriding ? (
            <Stack space="space.100">
              <WithInfo k="billOverride"><Text weight="medium">Why should this line be filed anyway?</Text></WithInfo>
              <TextArea name="note" placeholder="For example: USAC extended the service delivery deadline for this FRN; the letter is attached to this request." onChange={(e) => { note.current = e.target.value; }} />
              <ButtonGroup>
                <Button appearance="primary" onClick={() => act('overrideBill', { note: note.current }, 'override')} isDisabled={Boolean(busy)}>{busy === 'override' ? 'Saving' : 'Save the note and allow the line'}</Button>
                <Button appearance="subtle" onClick={() => setOverriding(false)} isDisabled={Boolean(busy)}>Cancel</Button>
              </ButtonGroup>
            </Stack>
          ) : (
            <Inline space="space.100" alignBlock="center" shouldWrap>
            <ButtonGroup>
              {v.canMarkFiled && <Button appearance="primary" onClick={() => act('markBillFiled', { filed: true }, 'filed')} isDisabled={Boolean(busy)}>{busy === 'filed' ? 'Saving' : 'Mark filed in EPC'}</Button>}
              {v.canUnfile && <Button onClick={() => act('markBillFiled', { filed: false }, 'filed')} isDisabled={Boolean(busy)}>{busy === 'filed' ? 'Saving' : 'Not filed after all'}</Button>}
              {v.canOverride && <Button onClick={() => setOverriding(true)} isDisabled={Boolean(busy)}>Override with a note</Button>}
              <Button appearance="subtle" onClick={() => act('recheckBill', {}, 'read')} isDisabled={Boolean(busy)}>{busy === 'read' ? 'Reading the bill' : 'Read the bill again'}</Button>
            </ButtonGroup>
            <Info k="billActions" />
            </Inline>
          )}
          {error && <SectionMessage appearance="warning"><Text>{error}</Text></SectionMessage>}
        </Stack>
      )}

      {v.published && (
        <WithInfo k="billPublished"><Muted>{v.published}</Muted></WithInfo>
      )}
    </Stack>
  );
}

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
