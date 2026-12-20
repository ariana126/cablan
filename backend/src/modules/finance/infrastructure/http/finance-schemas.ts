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
