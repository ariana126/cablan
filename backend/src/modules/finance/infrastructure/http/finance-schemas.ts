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
      : 'The status moved since the user saw it, the move is not allowed from it, or (step back, void) an obligation is settled (area 4, its titles in `obligations`) or an invoice is converted',
    schema: {
      oneOf: [
        ...problems.map((problem) => schemaOf(problem)),
        ...(withExpired ? [] : [OBLIGATION_SETTLED_SCHEMA]),
      ],
    },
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
    'The pro-forma changed since the user read it, it is not approved, or one of the conversion’s firm obligations is settled (area 4, its titles in `obligations`)',
  schema: {
    oneOf: [
      schemaOf(FINANCE_PROBLEMS.proformaChanged),
      schemaOf(FINANCE_PROBLEMS.proformaNotApproved),
      OBLIGATION_SETTLED_SCHEMA,
    ],
  },
};

/** (Area 4) every customer account route's 404 for a customer finance does not know. */
export const CustomerAccountNotFoundResponse = {
  description:
    'No pro-forma or receipt from the start date on names this detail code, and it has no account record',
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

/** (Area 4) a write's 400 refusals, in the contract's order (a malformed body is the usual `validation-error`). */
export function accountRefusalResponse(...problems: readonly FinanceProblem[]) {
  return {
    description:
      'A malformed body (validation-error), or the account refuses the write',
    schema: {
      oneOf: [
        ValidationErrorSchema,
        ...problems.map((problem) => schemaOf(problem)),
      ],
    },
  };
}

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
