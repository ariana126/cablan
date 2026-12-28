import { ProformaMoveName } from '@finance/domain/value/proforma-status-name';
import {
  domainErrorSchema,
  ValidationErrorSchema,
} from '@framework/infrastructure';

import { FINANCE_PROBLEMS, FinanceProblem } from './finance-problems';

function schemaOf(problem: FinanceProblem) {
  return domainErrorSchema(
    problem.type,
    problem.title,
    problem.status,
    problem.detail,
  );
}

/** (Area 4) 409 `obligation-settled`, the settled obligations' titles in `obligations`. */
const OBLIGATION_SETTLED_SCHEMA = domainErrorSchema(
  FINANCE_PROBLEMS.obligationSettled.type,
  FINANCE_PROBLEMS.obligationSettled.title,
  FINANCE_PROBLEMS.obligationSettled.status,
  FINANCE_PROBLEMS.obligationSettled.detail,
  {
    obligations: {
      type: 'array',
      items: { type: 'string' },
      example: ['پیش‌پرداخت', 'قسط 1 فاکتور 10347'],
    },
  },
);

export const SalesDataUnavailableResponse = {
  description: 'Nosa, where the sales documents are kept, cannot be read',
  schema: schemaOf(FINANCE_PROBLEMS.salesDataUnavailable),
};

export const ProformaNotFoundResponse = {
  description:
    'No series-20 pro-forma dated on or after the start date has this reference in the sales data now',
  schema: schemaOf(FINANCE_PROBLEMS.proformaNotFound),
};

/** What blocks a void or a close, in the order they are checked (area 7b), and the amounts the user saw having changed. */
const ENDING_BLOCKED_SCHEMAS = [
  schemaOf(FINANCE_PROBLEMS.proformaHasUnconvertedInvoices),
  schemaOf(FINANCE_PROBLEMS.proformaChequeBounced),
  schemaOf(FINANCE_PROBLEMS.proformaWithoutDetailCode),
];
const ENDING_CHANGED_SCHEMA = schemaOf(FINANCE_PROBLEMS.proformaEndingChanged);

/** What each move is refused with beyond its status, in the order checked. */
const MOVE_CONFLICTS = {
  approve: {
    description: 'the approval date is after the validity date',
    schemas: [schemaOf(FINANCE_PROBLEMS.proformaExpired)],
  },
  'step-back': {
    description:
      'an invoice is converted, or an obligation is settled (area 4, its titles in `obligations`)',
    schemas: [
      schemaOf(FINANCE_PROBLEMS.proformaHasConvertedInvoices),
      OBLIGATION_SETTLED_SCHEMA,
    ],
  },
  void: {
    description:
      'an invoice is linked to it, something of its money must be decided first, or what it would do is not what the user saw (area 7b)',
    schemas: [
      schemaOf(FINANCE_PROBLEMS.proformaHasConvertedInvoices),
      ...ENDING_BLOCKED_SCHEMAS,
      ENDING_CHANGED_SCHEMA,
    ],
  },
  close: {
    description:
      'an invoice is not converted, something of its money must be decided first, or what it would do is not what the user saw (area 7b)',
    schemas: [...ENDING_BLOCKED_SCHEMAS, ENDING_CHANGED_SCHEMA],
  },
  reopen: {
    description: 'it is replaced (area 7b)',
    schemas: [schemaOf(FINANCE_PROBLEMS.proformaReplaced)],
  },
} as const satisfies Record<
  ProformaMoveName,
  { description: string; schemas: readonly object[] }
>;

/** A move's 409s: the status moved meanwhile, a move it does not allow, or what this move is refused with. */
export function moveConflictResponse(move: ProformaMoveName) {
  const { description, schemas } = MOVE_CONFLICTS[move];
  return {
    description: `The status moved since the user saw it, the move is not allowed from it, or ${description}`,
    schema: {
      oneOf: [
        schemaOf(FINANCE_PROBLEMS.proformaStatusChanged),
        schemaOf(FINANCE_PROBLEMS.proformaMoveNotAllowed),
        ...schemas,
      ],
    },
  };
}

/** (Area 7b) a link's 404s. */
export const LinkNotFoundResponse = {
  description: 'This pro-forma, or the old one, is not in the sales data now',
  schema: {
    oneOf: [
      schemaOf(FINANCE_PROBLEMS.proformaNotFound),
      schemaOf(FINANCE_PROBLEMS.linkedProformaNotFound),
    ],
  },
};

/** (Area 7b) a link's 409s, in the contract's order. */
export const LinkConflictResponse = {
  description:
    'Either pro-forma changed since the user saw it, the two cannot be linked, or (a replacement) the old one cannot be ended or would be otherwise than the user saw',
  schema: {
    oneOf: [
      schemaOf(FINANCE_PROBLEMS.proformaChanged),
      schemaOf(FINANCE_PROBLEMS.proformaNotLinkable),
      schemaOf(FINANCE_PROBLEMS.proformaAlreadyLinked),
      schemaOf(FINANCE_PROBLEMS.linkedProformaOfAnotherCustomer),
      schemaOf(FINANCE_PROBLEMS.proformaStatusChanged),
      schemaOf(FINANCE_PROBLEMS.proformaLinkCircular),
      schemaOf(FINANCE_PROBLEMS.proformaAlreadyReplaced),
      schemaOf(FINANCE_PROBLEMS.proformaVoid),
      ...ENDING_BLOCKED_SCHEMAS,
      ENDING_CHANGED_SCHEMA,
    ],
  },
};

/** (Area 7b) a link removal's 404: neither pro-forma need be in the sales data. */
export const ProformaLinkNotFoundResponse = {
  description: 'This pro-forma has no link in force',
  schema: schemaOf(FINANCE_PROBLEMS.proformaLinkNotFound),
};

/** A write's 409 when the record moved on from the version the user saw. */
export const ProformaChangedResponse = {
  description: 'The pro-forma changed since the version the user saw',
  schema: schemaOf(FINANCE_PROBLEMS.proformaChanged),
};

/**
 * A terms or deliveries save's 409s: the record moved on from the version
 * the user saw, the pro-forma is void or closed, or (deliveries) a removed
 * delivery is one the terms name.
 */
export function settlementConflictResponse(withDeliveryInUse: boolean) {
  const problems = [
    schemaOf(FINANCE_PROBLEMS.proformaChanged),
    schemaOf(FINANCE_PROBLEMS.settlementNotEditable),
    // (Areas 3, 4) the terms only: deliveries stay editable.
    ...(withDeliveryInUse
      ? []
      : [
          OBLIGATION_SETTLED_SCHEMA,
          schemaOf(FINANCE_PROBLEMS.settlementTermsLockedByConversion),
        ]),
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
      : 'The pro-forma changed since the user read it, it is void or closed, an obligation it would take out is settled (area 4, its titles in `obligations`), or an invoice is converted',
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
          FINANCE_PROBLEMS.invoiceHasOwnTerms,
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
      ? 'The invoice’s own terms cover it (area 3b), the pro-forma changed since the user read it, the invoice’s amount changed since the proposal, or a conversion’s condition does not hold'
      : 'A conversion’s condition does not hold',
    schema: { oneOf: problems.map((problem) => schemaOf(problem)) },
  };
}

/** An undo's 409s (area 3). */
export const undoConflictResponse = {
  description:
    'The pro-forma changed since the user read it, it is not approved, one of the conversion’s firm obligations is settled (area 4, its titles in `obligations`), or a return of the invoice’s part on this pro-forma is decided (area 7)',
  schema: {
    oneOf: [
      schemaOf(FINANCE_PROBLEMS.proformaChanged),
      schemaOf(FINANCE_PROBLEMS.proformaNotApproved),
      OBLIGATION_SETTLED_SCHEMA,
      schemaOf(FINANCE_PROBLEMS.invoiceReturnDecided),
    ],
  },
};

/** (Area 4) every customer account route's 404 for a customer finance does not know. */
export const CustomerAccountNotFoundResponse = {
  description:
    'No pro-forma, receipt, sales return or invoice with terms from the start date on names this detail code, and it has no account record',
  schema: schemaOf(FINANCE_PROBLEMS.customerAccountNotFound),
};

/** (Area 4) a write's 409: the account changed since the version the user saw, or a lost race. */
export const CustomerAccountChangedResponse = {
  description:
    'The account changed since the version the user saw (`expectedVersion`), or another write won the race',
  schema: schemaOf(FINANCE_PROBLEMS.customerAccountChanged),
};

/** (Area 4) a write's 404s beyond the account's own, in the contract's order. */
export function accountNotFoundResponse(
  ...problems: readonly FinanceProblem[]
) {
  return {
    description:
      'The customer, or what the request names of its account, is not found',
    schema: {
      oneOf: [
        schemaOf(FINANCE_PROBLEMS.customerAccountNotFound),
        ...problems.map((problem) => schemaOf(problem)),
      ],
    },
  };
}

/** (Receipt triage) a read's 400: nothing but its query can be wrong. */
export const MalformedQueryResponse = {
  description: 'A malformed query (validation-error)',
  schema: ValidationErrorSchema,
};

/** (Receipt triage) a decision's 404: the customer has no such receipt in Nosa now, known to finance or not. */
export const ReceiptNotFoundResponse = {
  description:
    'Nosa holds no such receipt of this customer from the start date on',
  schema: schemaOf(FINANCE_PROBLEMS.receiptNotFound),
};

/** (Receipt triage) a decision's 409s, in the contract's order. */
export function receiptDecisionConflictResponse(
  alreadyDecided: FinanceProblem,
) {
  return {
    description:
      'The account changed since the version the user saw (`version`), another write won the race, or the receipt is already so',
    schema: {
      oneOf: [
        schemaOf(FINANCE_PROBLEMS.customerAccountChanged),
        schemaOf(alreadyDecided),
      ],
    },
  };
}

/** (Area 7) the 409s of a return's decision or its undo beyond the account's own, in the contract's order. */
export function returnConflictResponse(...problems: readonly FinanceProblem[]) {
  return {
    description:
      'The account, the return or its pro-forma changed since the user saw it, or something else must be decided or undone first',
    schema: {
      oneOf: [
        schemaOf(FINANCE_PROBLEMS.customerAccountChanged),
        ...problems.map((problem) => schemaOf(problem)),
      ],
    },
  };
}

/** The 409s of an opening obligation's undo. */
export const OpeningObligationUndoConflictResponse = {
  description:
    'The account changed since the version the user saw, or something settles the obligation',
  schema: {
    oneOf: [
      schemaOf(FINANCE_PROBLEMS.customerAccountChanged),
      OBLIGATION_SETTLED_SCHEMA,
    ],
  },
};

/** (Areas 3b, 4) a write's 400 refusals, in the contract's order (a malformed body is the usual `validation-error`). */
export function accountRefusalResponse(...problems: readonly FinanceProblem[]) {
  return {
    description: 'A malformed body (validation-error), or the write is refused',
    schema: {
      oneOf: [
        ValidationErrorSchema,
        ...problems.map((problem) => schemaOf(problem)),
      ],
    },
  };
}

/** (Area 3b) an invoice's 404: the list does not show it and nothing was ever saved of it (the page), or its write has nothing to be on. */
export const SalesInvoiceNotFoundResponse = {
  description:
    'Not an invoice without a pro-forma: not in Nosa from the start date on, or with no unlinked part (a removal: with no record)',
  schema: schemaOf(FINANCE_PROBLEMS.salesInvoiceNotFound),
};

/** (Area 3b) a save's 409s, in the contract's order. */
export const SaveInvoiceTermsConflictResponse = {
  description:
    'The terms or the unlinked amount changed since the user saw them, an obligation is settled (its titles in `obligations`), a return of the invoice’s own part is decided, or the invoice is still converted on a pro-forma',
  schema: {
    oneOf: [
      schemaOf(FINANCE_PROBLEMS.invoiceAgreementChanged),
      schemaOf(FINANCE_PROBLEMS.salesInvoiceAmountChanged),
      OBLIGATION_SETTLED_SCHEMA,
      schemaOf(FINANCE_PROBLEMS.invoiceReturnDecided),
      schemaOf(FINANCE_PROBLEMS.invoiceStillConverted),
    ],
  },
};

/** (Area 3b) a removal's 409s, in the contract's order. */
export const RemoveInvoiceTermsConflictResponse = {
  description:
    'The terms changed since the user saw them, there are none, an obligation is settled (its titles in `obligations`), or a return of the invoice’s own part is decided',
  schema: {
    oneOf: [
      schemaOf(FINANCE_PROBLEMS.invoiceAgreementChanged),
      schemaOf(FINANCE_PROBLEMS.invoiceTermsMissing),
      OBLIGATION_SETTLED_SCHEMA,
      schemaOf(FINANCE_PROBLEMS.invoiceReturnDecided),
    ],
  },
};

/** (Area 6) the sales plan's 400s: a malformed query, or a range it does not take. */
export const SalesPlanRefusalResponse = {
  description:
    'A malformed query (validation-error), or a range that ends before it starts or is longer than 120 months or 366 days',
  schema: {
    oneOf: [
      ValidationErrorSchema,
      schemaOf(FINANCE_PROBLEMS.salesPlanRangeInvalid),
      schemaOf(FINANCE_PROBLEMS.salesPlanRangeTooLong),
    ],
  },
};
