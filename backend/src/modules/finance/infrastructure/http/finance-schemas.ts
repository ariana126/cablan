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

/** A move's 409s: the status moved meanwhile, a move it does not allow, or (approve) expired. */
export function moveConflictResponse(withExpired: boolean) {
  const problems = [
    FINANCE_PROBLEMS.proformaStatusChanged,
    FINANCE_PROBLEMS.proformaMoveNotAllowed,
    ...(withExpired ? [FINANCE_PROBLEMS.proformaExpired] : []),
  ];
  return {
    description: withExpired
      ? 'The status moved since the user saw it, the move is not allowed from it, or the approval date is after the validity date'
      : 'The status moved since the user saw it, or the move is not allowed from it',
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
      : 'The pro-forma changed since the user read it, or it is void or closed',
    schema: { oneOf: problems },
  };
}
