// The "Paid bills" JSM form.
//
// A district business office sends Drawdown one paid bill per portal request.
// The answers are exactly the inputs a BEAR (FCC Form 472) line needs, as laid
// out on EPC's "Add New Invoice Line" screen. Drawdown creates this form in
// the consultant's service project during setup, so a judge's site gets it
// without manual configuration.
//
// Question type codes come from the Forms REST API:
//   ts short text, da date, no number, at attachment.
// questionKey gives each answer a stable name that the bill reader matches on.

export const BILL_QUESTIONS = {
  1: { questionKey: 'frn', type: 'ts', label: 'FRN (funding request number)', description: 'The 10-digit FRN this bill is for, for example 2599000572.', validation: { rq: true, rgx: { p: '^\\d{10}$', m: 'Enter the 10-digit FRN.' } } },
  2: { questionKey: 'billed_date', type: 'da', label: 'Customer billed date (or last day of work for one-time items)', description: 'The date on the bill. For installation or equipment, the shipping date or last day of work.', validation: { rq: true } },
  3: { questionKey: 'period_start', type: 'da', label: 'Service period start', validation: { rq: false } },
  4: { questionKey: 'period_end', type: 'da', label: 'Service period end', validation: { rq: false } },
  5: { questionKey: 'undiscounted', type: 'no', label: 'Total eligible undiscounted amount (USD)', description: 'The full eligible cost on this bill before the E-Rate discount.', validation: { rq: true, mnn: 0 } },
  6: { questionKey: 'paid', type: 'no', label: 'Amount the school or library paid (USD)', description: 'BEAR reimburses only bills paid in full.', validation: { rq: true, mnn: 0 } },
  7: { questionKey: 'proof', type: 'at', label: 'Bill and proof of payment', description: 'Attach the bill and the payment record.', validation: { rq: false } },
};

// Forms lays questions out with an ADF document per section. Each question is
// an "extension" node that points at a question id.
function questionNode(id) {
  return {
    type: 'extension',
    attrs: {
      extensionType: 'com.thinktilt.proforma',
      extensionKey: 'question',
      parameters: { id: Number(id) },
    },
  };
}

export function billsFormTemplate({ requestTypeIds = [] } = {}) {
  return {
    design: {
      settings: {
        name: 'Paid bills (Drawdown)',
        language: 'en',
        submit: { lock: false, pdf: false },
      },
      questions: BILL_QUESTIONS,
      sections: {},
      conditions: {},
      layout: [
        {
          version: 1,
          type: 'doc',
          content: [
            {
              type: 'paragraph',
              content: [{ type: 'text', text: 'One bill per request. Drawdown turns it into an invoice line for your consultant to file in EPC.' }],
            },
            ...Object.keys(BILL_QUESTIONS).map(questionNode),
          ],
        },
      ],
    },
    ...(requestTypeIds.length
      ? { publish: { portal: { portalRequestTypeIds: requestTypeIds, submitOnCreate: true, validateOnCreate: true } } }
      : {}),
  };
}
