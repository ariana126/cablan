import { domainErrorSchema } from '@framework/infrastructure';

import { FINANCE_PROBLEMS, FinanceProblem } from './finance-problems';

function schemaOf(problem: FinanceProblem) {
  return domainErrorSchema(
    problem.type,
    problem.title,
    problem.status,
    problem.detail,
  );
}

export const SalesDataUnavailableResponse = {
  description: 'Nosa, where the sales documents are kept, cannot be read',
  schema: schemaOf(FINANCE_PROBLEMS.salesDataUnavailable),
};

export const ProformaNotFoundResponse = {
  description:
    'No series-20 pro-forma dated on or after the start date has this reference in the sales data now',
  schema: schemaOf(FINANCE_PROBLEMS.proformaNotFound),
};

/**
 * A move's 409s: the status moved meanwhile, a move it does not allow, or
 * (approve) expired, or (step back, void) an invoice converted (area 3).
 */
export function moveConflictResponse(withExpired: boolean) {
  const problems = [
    FINANCE_PROBLEMS.proformaStatusChanged,
    FINANCE_PROBLEMS.proformaMoveNotAllowed,
    ...(withExpired
      ? [FINANCE_PROBLEMS.proformaExpired]
      : [FINANCE_PROBLEMS.proformaHasConvertedInvoices]),
  ];
  return {
    description: withExpired
      ? 'The status moved since the user saw it, the move is not allowed from it, or the approval date is after the validity date'
      : 'The status moved since the user saw it, the move is not allowed from it, or (step back, void) an invoice is converted',
    schema: { oneOf: problems.map((problem) => schemaOf(problem)) },
  };
}

/**
 * A terms or deliveries save's 409s: the record moved on from the version
 * the user saw, the pro-forma is void or closed, or (deliveries) a removed
 * delivery is one the terms name.
 */
export function settlementConflictResponse(withDeliveryInUse: boolean) {
  const problems = [
    schemaOf(FINANCE_PROBLEMS.proformaChanged),
    schemaOf(FINANCE_PROBLEMS.settlementNotEditable),
    // (Area 3) the terms only: deliveries stay editable.
    ...(withDeliveryInUse
      ? []
      : [schemaOf(FINANCE_PROBLEMS.settlementTermsLockedByConversion)]),
    ...(withDeliveryInUse
      ? [
          domainErrorSchema(
            FINANCE_PROBLEMS.deliveryInUse.type,
            FINANCE_PROBLEMS.deliveryInUse.title,
            FINANCE_PROBLEMS.deliveryInUse.status,
            FINANCE_PROBLEMS.deliveryInUse.detail,
            {
              terms: {
                type: 'array',
                items: { type: 'string' },
                example: ['قسط 1', 'قسط 2'],
              },
            },
          ),
        ]
      : []),
  ];
  return {
    description: withDeliveryInUse
      ? 'The pro-forma changed since the user read it, it is void or closed, or a removed delivery is named by the terms (their titles in `terms`)'
      : 'The pro-forma changed since the user read it, it is void or closed, or an invoice is converted',
    schema: { oneOf: problems },
  };
}

/** A proposal's or a conversion's 404s (area 3). */
export const ConversionNotFoundResponse = {
  description:
    'The pro-forma is not in the sales data now, or Nosa does not link this invoice to it',
  schema: {
    oneOf: [
      schemaOf(FINANCE_PROBLEMS.proformaNotFound),
      schemaOf(FINANCE_PROBLEMS.proformaInvoiceNotFound),
    ],
  },
};

/** An undo's 404s (area 3). */
export const UndoNotFoundResponse = {
  description:
    'The pro-forma is not in the sales data now, or the invoice has no active conversion on it',
  schema: {
    oneOf: [
      schemaOf(FINANCE_PROBLEMS.proformaNotFound),
      schemaOf(FINANCE_PROBLEMS.invoiceConversionNotFound),
    ],
  },
};

/**
 * A conversion's 409s, in the contract's order (area 3); the proposal's are
 * the same without the version and the invoice's amount.
 */
export function conversionConflictResponse(withBody: boolean) {
  const problems = [
    ...(withBody
      ? [
          FINANCE_PROBLEMS.proformaChanged,
          FINANCE_PROBLEMS.invoiceAmountChanged,
        ]
      : []),
    FINANCE_PROBLEMS.proformaNotApproved,
    FINANCE_PROBLEMS.settlementTermsIncomplete,
    FINANCE_PROBLEMS.obligationsMismatch,
    FINANCE_PROBLEMS.invoiceAlreadyConverted,
    FINANCE_PROBLEMS.invoiceAmountZero,
  ];
  return {
    description: withBody
      ? 'The pro-forma changed since the user read it, the invoice’s amount changed since the proposal, or a conversion’s condition does not hold'
      : 'A conversion’s condition does not hold',
    schema: { oneOf: problems.map((problem) => schemaOf(problem)) },
  };
}

/** An undo's 409s (area 3). */
export const undoConflictResponse = {
  description:
    'The pro-forma changed since the user read it, or it is not approved',
  schema: {
    oneOf: [
      schemaOf(FINANCE_PROBLEMS.proformaChanged),
      schemaOf(FINANCE_PROBLEMS.proformaNotApproved),
    ],
  },
};
