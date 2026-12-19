// The Developers tab: connect your own agent to the book through Atlassian's
// MCP server, and run any of the four tools live, as yourself, through the
// handler an MCP client or the Rovo agent calls.
import React, { useEffect, useState } from 'react';
import { Box, CodeBlock, DynamicTable, Heading, Inline, Label, List, ListItem, LoadingButton, Select, SectionMessage, Stack, Text, Textfield, xcss } from '@forge/react';
import { invoke } from '@forge/bridge';
import { Muted, WithInfo } from './ui.jsx';

const APP_ID = '26b8449c-ab12-445d-a66f-6c3b3386f99d';
export const MCP_ENDPOINT = `https://mcp.atlassian.com/forge/${APP_ID}`;
const CLIENT_CONFIG = JSON.stringify({ mcpServers: { drawdown: { url: MCP_ENDPOINT } } }, null, 2);

// The four tools, with inputs filled from ESC Region 12's public book. The
// at-risk date is left empty (the tool takes the next 31 March), so the
// example never goes stale; the bill key is filled from this site on load.
export const TOOLS = [
  { name: 'at-risk', title: 'Money at risk', what: 'Funding requests with nothing paid out and no extension asked, due by a date and still in time to ask: count, clients, total and up to 25 rows.',
    fields: [{ name: 'before', label: 'Deadline on or before', hint: 'YYYY-MM-DD, empty for the next 31 March', value: '' }] },
  { name: 'frn-deadlines', title: 'FRN deadlines', what: 'Every date for one FRN, USAC\'s beside ours, with the rule, the lane and the amounts.',
    fields: [{ name: 'frn', label: 'FRN', hint: '10 digits', value: '2599004987' }] },
  { name: 'bear-lines', title: 'Invoice line for a bill', what: 'The BEAR line Drawdown prepared from a Paid bills request, or every line for an FRN.',
    fields: [{ name: 'request', label: 'Paid bills request', hint: 'A work item key, such as EBOOK-12', value: '' }, { name: 'frn', label: 'or FRN', hint: '10 digits', value: '' }] },
  { name: 'extension-batch', title: 'Extension request batch', what: 'The FRN list for EPC\'s extension request, per client, the last day to ask, and any Customer Service case draft.',
    fields: [] },
];

const narrow = xcss({ maxWidth: '760px' });

export function Developers() {
  const [pick, setPick] = useState(TOOLS[0].name);
  const tool = TOOLS.find((t) => t.name === pick);
  // Uncontrolled text fields (UI Kit drops keystrokes on controlled ones):
  // values are kept here as they are typed; changing tool remounts the fields.
  const [values, setValues] = useState(() => Object.fromEntries(TOOLS.map((t) => [t.name, Object.fromEntries(t.fields.map((f) => [f.name, f.value]))])));
  const [busy, setBusy] = useState(false);
  const [out, setOut] = useState(null);
  // The newest Paid bills request on this site, so the bear-lines example runs
  // on a real bill wherever Drawdown is installed. Filled only while the field
  // is still empty; `filled` remounts the uncontrolled field to show it.
  const [filled, setFilled] = useState(0);
  useEffect(() => {
    let live = true;
    invoke('getDevDefaults').then((d) => {
      if (!live || !d?.billKey) return;
      setValues((all) => (all['bear-lines'].request ? all : { ...all, 'bear-lines': { ...all['bear-lines'], request: d.billKey } }));
      setFilled((n) => n + 1);
    }).catch(() => {});
    return () => { live = false; };
  }, []);

  const run = async () => {
    setBusy(true);
    try {
      setOut(await invoke('liveCall', { tool: pick, inputs: values[pick] }));
    } catch (e) {
      setOut({ failed: 'The call did not reach Drawdown. Reload the page and try again.' });
    }
    setBusy(false);
  };
  const options = TOOLS.map((t) => ({ label: t.title, value: t.name }));

  return (
    <Stack space="space.400">
      <Box xcss={narrow}>
        <Stack space="space.100">
          <Text size="large" weight="semibold">Four read-only tools for your own agents, through Atlassian's MCP server.</Text>
          <Text>Claude, Cursor or any MCP client asks the book what the Rovo agent asks it, and gets the same finished figures. Tools read the last sync; nothing is written and nothing goes to USAC.</Text>
        </Stack>
      </Box>

      <Stack space="space.150">
        <WithInfo k="devConnect"><Heading size="small" as="h2">Connect your agent</Heading></WithInfo>
        <Box xcss={narrow}>
          <List type="ordered">
            <ListItem>A site or organization admin allows Drawdown's tools in Atlassian Administration: Apps, Sites, this site, Connected apps, Drawdown.</ListItem>
            <ListItem>Add the server URL below to any MCP client that takes a remote server.</ListItem>
            <ListItem>Sign in when the client asks and choose this site. Each tool checks that you can browse this book's project before it answers.</ListItem>
          </List>
        </Box>
        <CodeBlock text={MCP_ENDPOINT} language="text" showLineNumbers={false} />
        <Muted>Client config, for clients that read an mcpServers block:</Muted>
        <CodeBlock text={CLIENT_CONFIG} language="json" showLineNumbers={false} />
      </Stack>

      <Stack space="space.150">
        <WithInfo k="devTools"><Heading size="small" as="h2">Tools</Heading></WithInfo>
        <DynamicTable
          label="The tools Drawdown's MCP server exposes"
          head={{ cells: [
            { key: 'tool', content: 'Tool', width: 18 },
            { key: 'what', content: 'What it returns', width: 52 },
            { key: 'inputs', content: 'Inputs', width: 30 },
          ] }}
          rows={TOOLS.map((t) => ({
            key: t.name,
            cells: [
              { content: <Text weight="medium">{t.name}</Text> },
              { content: <Text>{t.what}</Text> },
              { content: <Text size="small">{t.fields.length ? t.fields.map((f) => `${f.name} (${f.hint})`).join('; ') : 'None'}</Text> },
            ],
          }))}
        />
      </Stack>

      <Stack space="space.200">
        <WithInfo k="devLive"><Heading size="small" as="h2">Live call</Heading></WithInfo>
        <Muted size="medium">Runs a tool on this book as you, through the handler your MCP client calls, with the same access check.</Muted>
        <Inline space="space.200" alignBlock="end" shouldWrap>
          <Box xcss={xcss({ width: '240px' })}>
            <Stack space="space.050">
              <Label labelFor="dev-tool">Tool</Label>
              <Select inputId="dev-tool" options={options} value={options.find((o) => o.value === pick)} onChange={(o) => { if (o) { setPick(o.value); setOut(null); } }} />
            </Stack>
          </Box>
          {tool.fields.map((f) => (
            <Box key={`${pick}-${f.name}-${filled}`} xcss={xcss({ width: '220px' })}>
              <Stack space="space.050">
                <Label labelFor={`dev-${f.name}`}>{f.label}</Label>
                <Textfield id={`dev-${f.name}`} defaultValue={values[pick][f.name]} placeholder={f.hint}
                  onChange={(e) => { const v = e.target.value; setValues((all) => ({ ...all, [pick]: { ...all[pick], [f.name]: v } })); }} />
              </Stack>
            </Box>
          ))}
          <WithInfo k="devRun"><LoadingButton appearance="primary" isLoading={busy} onClick={run}>Run live call</LoadingButton></WithInfo>
        </Inline>
        {out?.failed && <SectionMessage appearance="warning"><Text>{out.failed}</Text></SectionMessage>}
        {out && !out.failed && (
          <Stack space="space.150">
            <Text>{out.ok ? `Answered in ${(out.ms / 1000).toFixed(1)} s.` : `The tool answered with a message: ${out.result?.error || out.error}`} This is the handler your MCP client calls.</Text>
            <Muted>Request</Muted>
            <CodeBlock text={JSON.stringify(out.request, null, 2)} language="json" showLineNumbers={false} />
            <Muted>Response</Muted>
            <CodeBlock text={JSON.stringify(out.result ?? { message: out.error }, null, 2)} language="json" showLineNumbers={false} shouldWrapLongLines />
          </Stack>
        )}
      </Stack>
    </Stack>
  );
}
