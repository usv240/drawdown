// Small UI Kit building blocks shared by the book screen and the FRN panel.
//
// UI Kit renders Atlassian's own components, so Drawdown follows Jira's
// light and dark themes and its type with no CSS of its own. Colour is used
// only to carry state: how soon a deadline is, which lane a request is in.
import React from 'react';
import { Box, Icon, Inline, Lozenge, Pressable, Stack, Text, Tooltip, xcss } from '@forge/react';
import { INFO } from '../lib/info.js';

// The "i" control: shown on hover and on keyboard focus, from the registry.
// Pass k="<registry key>", or text="..." for text that comes with the data
// (a rule's plain wording).
const infoStyle = xcss({
  borderRadius: 'border.radius.circle',
  backgroundColor: 'color.background.neutral.subtle',
  padding: 'space.0',
  display: 'inline-flex',
  ':hover': { backgroundColor: 'color.background.neutral.subtle.hovered' },
});
export function Info({ k, text }) {
  const content = text || INFO[k];
  if (!content) return null;
  return (
    <Tooltip content={content} position="top">
      <Pressable xcss={infoStyle} aria-label={`About this: ${content}`}>
        <Icon glyph="info" label="More about this" size="small" color="color.icon.subtle" />
      </Pressable>
    </Tooltip>
  );
}

// A label with its "i".
export function WithInfo({ k, text, children }) {
  return (
    <Inline space="space.050" alignBlock="center">
      {children}
      <Info k={k} text={text} />
    </Inline>
  );
}

// Secondary text: smaller and quieter, never used for running text.
export function Muted({ children, size = 'small' }) {
  return <Text size={size} color="color.text.subtle">{children}</Text>;
}

// Lane colours: one meaning each.
export const LANE_APPEARANCE = {
  invoiceNow: 'success',
  askExtension: 'moved',
  waitingOnBills: 'inprogress',
  waiverOnly: 'removed',
  closed: 'default',
};
export const LANE_LABEL = {
  invoiceNow: 'Invoice now',
  askExtension: 'Ask for extension',
  waitingOnBills: 'Waiting on bills',
  waiverOnly: 'Waiver only',
  closed: 'Closed',
};

export function LaneLozenge({ lane }) {
  return <Lozenge appearance={LANE_APPEARANCE[lane] || 'default'}>{LANE_LABEL[lane] || lane}</Lozenge>;
}

// A quiet panel: one tone step from the page, no shadow.
const panelStyle = xcss({
  backgroundColor: 'elevation.surface.sunken',
  borderRadius: 'border.radius.200',
  padding: 'space.200',
});
export function Panel({ children }) {
  return <Box xcss={panelStyle}><Stack space="space.150">{children}</Stack></Box>;
}

// A one-line label and value, value aligned to the end (for amounts).
export function Row({ label, value, strong }) {
  return (
    <Inline spread="space-between" alignBlock="baseline" space="space.200">
      <Text color={strong ? 'color.text' : 'color.text.subtle'}>{label}</Text>
      <Text weight={strong ? 'semibold' : 'regular'}>{value}</Text>
    </Inline>
  );
}

// A thin divider between groups in narrow panels.
const ruleStyle = xcss({ borderBlockEndWidth: 'border.width', borderBlockEndStyle: 'solid', borderColor: 'color.border' });
export function Rule() {
  return <Box xcss={ruleStyle} />;
}
