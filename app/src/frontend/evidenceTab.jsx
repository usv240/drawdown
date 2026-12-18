// The Evidence tab: does Drawdown's deadline calculation agree with USAC?
//
// Two parts. First, this site's own book: our invoice deadline against the
// date USAC publishes, on every funding request the last sync read, with
// every difference and its most likely reason. Second, the measured results
// behind the Devpost page, each with its method. USAC's date always counts.
import React, { useEffect, useState } from 'react';
import { Box, DynamicTable, Heading, Inline, SectionMessage, Spinner, Stack, Text, xcss } from '@forge/react';
import { invoke } from '@forge/bridge';
import { Muted, WithInfo } from './ui.jsx';

const n = (v) => Number(v).toLocaleString('en-US');
const measure = xcss({ maxWidth: '760px' });

export function Evidence() {
  const [res, setRes] = useState(null);
  useEffect(() => {
    invoke('getEvidence').then(setRes).catch(() => setRes({ error: 'Drawdown could not read the book. Reload the page to try again.' }));
  }, []);

  if (!res) {
    return (
      <Inline space="space.100" alignBlock="center">
        <Spinner size="medium" label="Checking every deadline in the book" />
        <Text color="color.text.subtle">Checking every deadline in the book</Text>
      </Inline>
    );
  }
  if (res.error) return <SectionMessage appearance="warning"><Text>{res.error}</Text></SectionMessage>;

  const inv = res.invoice;
  return (
    <Stack space="space.400">
      <Stack space="space.150">
        <WithInfo k="evidenceBook"><Heading size="small" as="h2">This book: our date against USAC's</Heading></WithInfo>
        {inv.checked === 0
          ? <Muted size="medium">The book has no funding request with a published deadline yet. The check runs after the first sync.</Muted>
          : (
            <Box xcss={measure}>
              <Stack space="space.100">
                <Text size="large" weight="semibold">
                  Our calculation gives USAC's own invoice deadline on {n(inv.matched)} of {n(inv.checked)} funding requests ({inv.rate}).
                </Text>
                <Text>
                  Form 486 deadline: {n(res.form486.matched)} of {n(res.form486.checked)} ({res.form486.rate}). USAC's date always counts; ours explains it and gives the one date USAC does not publish, the last day to ask for the extension.
                </Text>
                <Muted>From USAC's record read {res.syncedOn || 'at the last sync'}. {inv.skipped ? `${n(inv.skipped)} without a published deadline are left out.` : ''}</Muted>
              </Stack>
            </Box>
          )}
      </Stack>

      {res.differenceCount > 0 && (
        <Stack space="space.200">
          <WithInfo k="evidenceReasons"><Heading size="small" as="h2">Why {n(res.differenceCount)} dates differ</Heading></WithInfo>
          <DynamicTable
            label="Reasons our date and USAC's differ"
            head={{ cells: [
              { key: 'reason', content: 'Likely reason', width: 26 },
              { key: 'count', content: 'Funding requests', width: 14 },
              { key: 'what', content: 'What it means', width: 60 },
            ] }}
            rows={res.reasons.filter((r) => r.count > 0).map((r) => ({
              key: r.key,
              cells: [
                { content: <Text weight="medium">{r.label}</Text> },
                { content: <Text>{n(r.count)}</Text> },
                { content: <Text size="small">{r.text}</Text> },
              ],
            }))}
          />
          <DynamicTable
            label="Every funding request where the dates differ"
            head={{ cells: [
              { key: 'frn', content: 'Funding request', width: 30 },
              { key: 'usac', content: "USAC's date", width: 14 },
              { key: 'ours', content: 'Our date', width: 14 },
              { key: 'gap', content: 'Gap', width: 10 },
              { key: 'why', content: 'Likely reason', width: 32 },
            ] }}
            rows={res.differences.map((d) => ({
              key: d.frn,
              cells: [
                { content: <Stack space="space.025"><Text weight="medium">FRN {d.frn}</Text><Muted>{d.entity} · FY{d.fy}</Muted></Stack> },
                { content: <Text>{d.usac}</Text> },
                { content: <Text color="color.text.subtle">{d.ours}</Text> },
                { content: <Text>{d.days > 0 ? `${d.days} days later` : `${-d.days} days earlier`}</Text> },
                { content: <Text size="small">{d.reasonLabel}</Text> },
              ],
            }))}
            rowsPerPage={10}
          />
          {res.differenceCount > res.differences.length && <Muted>Showing the {res.differences.length} largest gaps of {n(res.differenceCount)}.</Muted>}
        </Stack>
      )}

      <Stack space="space.200">
        <WithInfo k="evidenceMeasured"><Heading size="small" as="h2">Measured on USAC's whole record</Heading></WithInfo>
        <Box xcss={measure}>
          <Text>The same engines, run on every funded request and invoice line USAC publishes. Scripts in the measure folder of the source re-run the deadline and line rows; the replay row is a unit test over 122 real lines.</Text>
        </Box>
        <DynamicTable
          label="Measured results"
          head={{ cells: [
            { key: 'what', content: 'What', width: 28 },
            { key: 'result', content: 'Result', width: 30 },
            { key: 'method', content: 'Method', width: 42 },
          ] }}
          rows={res.measured.map((m) => ({
            key: m.what,
            cells: [
              { content: <Text weight="medium">{m.what}</Text> },
              { content: <Stack space="space.050"><Text weight="semibold">{m.result}</Text><Text size="small" color="color.text.subtle">{m.detail}</Text></Stack> },
              { content: <Text size="small">{m.method}</Text> },
            ],
          }))}
        />
      </Stack>
    </Stack>
  );
}
