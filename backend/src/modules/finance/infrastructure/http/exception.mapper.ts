import { ProformaNotFound } from '@finance/application/exceptions';
import { ApprovalDateBeforeProforma } from '@finance/domain/exceptions/approval-date-before-proforma.exception';
import { ApprovalDateInFuture } from '@finance/domain/exceptions/approval-date-in-future.exception';
import { ProformaExpired } from '@finance/domain/exceptions/proforma-expired.exception';
import { ProformaMoveNotAllowed } from '@finance/domain/exceptions/proforma-move-not-allowed.exception';
import { ProformaMoveReasonRequired } from '@finance/domain/exceptions/proforma-move-reason-required.exception';
import { ProformaStatusChanged } from '@finance/domain/exceptions/proforma-status-changed.exception';
import { SalesDataUnavailable } from '@finance/domain/exceptions/sales-data-unavailable.exception';
import { ExceptionMapper, ProblemDetail } from '@framework/infrastructure';

import { FINANCE_PROBLEMS, FinanceProblem } from './finance-problems';

// What `instanceof` needs, rather than a constructor type:
// `SalesDataUnavailable`'s constructor is private (its factories make it).
interface ExceptionClass {
  [Symbol.hasInstance](value: unknown): boolean;
}

/** Each finance exception and the problem it is answered with. */
const PROBLEM_OF: ReadonlyArray<[ExceptionClass, FinanceProblem]> = [
  [SalesDataUnavailable, FINANCE_PROBLEMS.salesDataUnavailable],
  [ProformaNotFound, FINANCE_PROBLEMS.proformaNotFound],
  [ProformaStatusChanged, FINANCE_PROBLEMS.proformaStatusChanged],
  [ProformaMoveNotAllowed, FINANCE_PROBLEMS.proformaMoveNotAllowed],
  [ProformaMoveReasonRequired, FINANCE_PROBLEMS.proformaMoveReasonRequired],
  [ApprovalDateInFuture, FINANCE_PROBLEMS.approvalDateInFuture],
  [ApprovalDateBeforeProforma, FINANCE_PROBLEMS.approvalDateBeforeProforma],
  [ProformaExpired, FINANCE_PROBLEMS.proformaExpired],
];

/**
 * Finance's problems, each `detail` the Persian sentence the user reads.
 * The sales data being unreadable is the server's side, not the request's:
 * a 503, so the client shows it and the rest of the app carries on; its
 * cause stays in the log, never in the response.
 */
export class FinanceExceptionMapper implements ExceptionMapper {
  canMap(exception: unknown): boolean {
    return problemOf(exception) !== undefined;
  }

  toProblemDetail(exception: unknown): ProblemDetail {
    const problem = problemOf(exception)!;
    return new ProblemDetail(
      problem.type,
      problem.title,
      problem.status,
      problem.detail,
    );
  }
}

function problemOf(exception: unknown): FinanceProblem | undefined {
  return PROBLEM_OF.find(([type]) => exception instanceof type)?.[1];
}
