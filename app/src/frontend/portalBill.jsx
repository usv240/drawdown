// The portal panel (Jira Service Management portal request detail, "Your bill").
//
// Shown to the school or library's business office on its own Paid bills
// request in the customer portal. It closes the loop for the client: was the
// bill read, what E-Rate share it became, and whether the consultant has
// filed it with USAC. Every word and amount comes from the resolver
// (lib/billView.js clientBillView); nothing is computed here.
import React, { useEffect, useState } from 'react';
import ForgeReconciler, { SectionMessage, Spinner, Stack, Text } from '@forge/react';
import { invoke } from '@forge/bridge';

// One meaning per colour: done is green, a check is amber, a fix is red,
// reading is neutral.
const APPEARANCE = { done: 'success', check: 'warning', fix: 'error', reading: 'information' };

function App() {
  const [v, setV] = useState(null);
  useEffect(() => {
    invoke('getPortalBill').then(setV).catch(() => setV({ show: false }));
  }, []);
  if (!v) return <Spinner size="small" label="Loading your bill" />;
  if (!v.show) return null;
  return (
    <SectionMessage appearance={APPEARANCE[v.state] || 'information'} title={v.title}>
      <Stack space="space.050">
        {v.lines.map((l) => <Text key={l}>{l}</Text>)}
      </Stack>
    </SectionMessage>
  );
}

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
