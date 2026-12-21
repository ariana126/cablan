import {
  ProformaInvoiceNotFound,
  ProformaNotFound,
} from '@finance/application/exceptions';
import { ApprovalDateBeforeProforma } from '@finance/domain/exceptions/approval-date-before-proforma.exception';
import { ApprovalDateInFuture } from '@finance/domain/exceptions/approval-date-in-future.exception';
import { ConversionFirmAmountZero } from '@finance/domain/exceptions/conversion-firm-amount-zero.exception';
import { ConversionFirmTotalMismatch } from '@finance/domain/exceptions/conversion-firm-total-mismatch.exception';
import { ConversionForecastBelowZero } from '@finance/domain/exceptions/conversion-forecast-below-zero.exception';
import { ConversionRowsInvalid } from '@finance/domain/exceptions/conversion-rows-invalid.exception';
import { ConversionShrinkTotalMismatch } from '@finance/domain/exceptions/conversion-shrink-total-mismatch.exception';
import { DeliveryDateBeforeProforma } from '@finance/domain/exceptions/delivery-date-before-proforma.exception';
import { DeliveryInUse } from '@finance/domain/exceptions/delivery-in-use.exception';
import { InvoiceAlreadyConverted } from '@finance/domain/exceptions/invoice-already-converted.exception';
import { InvoiceAmountChanged } from '@finance/domain/exceptions/invoice-amount-changed.exception';
import { InvoiceAmountZero } from '@finance/domain/exceptions/invoice-amount-zero.exception';
import { InvoiceConversionNotFound } from '@finance/domain/exceptions/invoice-conversion-not-found.exception';
import { ObligationsMismatch } from '@finance/domain/exceptions/obligations-mismatch.exception';
import { ProformaChanged } from '@finance/domain/exceptions/proforma-changed.exception';
import { ProformaExpired } from '@finance/domain/exceptions/proforma-expired.exception';
import { ProformaHasConvertedInvoices } from '@finance/domain/exceptions/proforma-has-converted-invoices.exception';
import { ProformaMoveNotAllowed } from '@finance/domain/exceptions/proforma-move-not-allowed.exception';
import { ProformaMoveReasonRequired } from '@finance/domain/exceptions/proforma-move-reason-required.exception';
import { ProformaNotApproved } from '@finance/domain/exceptions/proforma-not-approved.exception';
import { ProformaStatusChanged } from '@finance/domain/exceptions/proforma-status-changed.exception';
import { SalesDataUnavailable } from '@finance/domain/exceptions/sales-data-unavailable.exception';
import { SettlementDeliveryNotFound } from '@finance/domain/exceptions/settlement-delivery-not-found.exception';
import { SettlementDueDateBeforeProforma } from '@finance/domain/exceptions/settlement-due-date-before-proforma.exception';
import { SettlementNotEditable } from '@finance/domain/exceptions/settlement-not-editable.exception';
import { SettlementPrepaymentDueBasis } from '@finance/domain/exceptions/settlement-prepayment-due-basis.exception';
import { SettlementRemainderZero } from '@finance/domain/exceptions/settlement-remainder-zero.exception';
import { SettlementTermsExceedFinalAmount } from '@finance/domain/exceptions/settlement-terms-exceed-final-amount.exception';
import { SettlementTermsIncomplete } from '@finance/domain/exceptions/settlement-terms-incomplete.exception';
import { SettlementTermsLockedByConversion } from '@finance/domain/exceptions/settlement-terms-locked-by-conversion.exception';
import { SettlementTermsMultipleRemainders } from '@finance/domain/exceptions/settlement-terms-multiple-remainders.exception';
import { ExceptionMapper, ProblemDetail } from '@framework/infrastructure';
import { HttpStatus } from '@nestjs/common';

import {
  deliveryInUseDetail,
  FINANCE_PROBLEMS,
  FinanceProblem,
  settlementDeliveryNotFoundDetail,
} from './finance-problems';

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
  [ProformaChanged, FINANCE_PROBLEMS.proformaChanged],
  [SettlementNotEditable, FINANCE_PROBLEMS.settlementNotEditable],
  [
    SettlementTermsMultipleRemainders,
    FINANCE_PROBLEMS.settlementTermsMultipleRemainders,
  ],
  [SettlementPrepaymentDueBasis, FINANCE_PROBLEMS.settlementPrepaymentDueBasis],
  [
    SettlementDueDateBeforeProforma,
    FINANCE_PROBLEMS.settlementDueDateBeforeProforma,
  ],
  [SettlementDeliveryNotFound, FINANCE_PROBLEMS.settlementDeliveryNotFound],
  [
    SettlementTermsExceedFinalAmount,
    FINANCE_PROBLEMS.settlementTermsExceedFinalAmount,
  ],
  [SettlementRemainderZero, FINANCE_PROBLEMS.settlementRemainderZero],
  [DeliveryDateBeforeProforma, FINANCE_PROBLEMS.deliveryDateBeforeProforma],
  [DeliveryInUse, FINANCE_PROBLEMS.deliveryInUse],
  [ProformaInvoiceNotFound, FINANCE_PROBLEMS.proformaInvoiceNotFound],
  [InvoiceAmountChanged, FINANCE_PROBLEMS.invoiceAmountChanged],
  [ProformaNotApproved, FINANCE_PROBLEMS.proformaNotApproved],
  [SettlementTermsIncomplete, FINANCE_PROBLEMS.settlementTermsIncomplete],
  [ObligationsMismatch, FINANCE_PROBLEMS.obligationsMismatch],
  [InvoiceAlreadyConverted, FINANCE_PROBLEMS.invoiceAlreadyConverted],
  [InvoiceAmountZero, FINANCE_PROBLEMS.invoiceAmountZero],
  [ConversionFirmAmountZero, FINANCE_PROBLEMS.conversionFirmAmountZero],
  [ConversionFirmTotalMismatch, FINANCE_PROBLEMS.conversionFirmTotalMismatch],
  [ConversionForecastBelowZero, FINANCE_PROBLEMS.conversionForecastBelowZero],
  [
    ConversionShrinkTotalMismatch,
    FINANCE_PROBLEMS.conversionShrinkTotalMismatch,
  ],
  [InvoiceConversionNotFound, FINANCE_PROBLEMS.invoiceConversionNotFound],
  [ProformaHasConvertedInvoices, FINANCE_PROBLEMS.proformaHasConvertedInvoices],
  [
    SettlementTermsLockedByConversion,
    FINANCE_PROBLEMS.settlementTermsLockedByConversion,
  ],
];

/**
 * Finance's problems, each `detail` the Persian sentence the user reads —
 * built from the exception where it names a delivery (and, for
 * `delivery-in-use`, the terms naming it, also sent as `terms`).
 * The sales data being unreadable is the server's side, not the request's:
 * a 503, so the client shows it and the rest of the app carries on; its
 * cause stays in the log, never in the response.
 */
export class FinanceExceptionMapper implements ExceptionMapper {
  canMap(exception: unknown): boolean {
    return (
      exception instanceof ConversionRowsInvalid ||
      problemOf(exception) !== undefined
    );
  }

  toProblemDetail(exception: unknown): ProblemDetail {
    if (exception instanceof ConversionRowsInvalid) {
      // Rows outside the proposal are a malformed body the pipe cannot see:
      // the framework's validation problem, as the contract says.
      return new ProblemDetail(
        'validation-error',
        'Validation Error',
        HttpStatus.BAD_REQUEST,
        'One or more fields failed validation.',
        undefined,
        { errors: exception.errors.map((error) => ({ ...error })) },
      );
    }
    const problem = problemOf(exception)!;
    if (
      exception instanceof ConversionFirmTotalMismatch ||
      exception instanceof ConversionShrinkTotalMismatch
    ) {
      return new ProblemDetail(
        problem.type,
        problem.title,
        problem.status,
        problem.detail,
        undefined,
        { expected: Number(exception.expected) },
      );
    }
    if (exception instanceof SettlementDeliveryNotFound) {
      return new ProblemDetail(
        problem.type,
        problem.title,
        problem.status,
        settlementDeliveryNotFoundDetail(exception.deliveryNumber),
      );
    }
    if (exception instanceof DeliveryInUse) {
      return new ProblemDetail(
        problem.type,
        problem.title,
        problem.status,
        deliveryInUseDetail(exception.deliveryNumber, exception.termTitles),
        undefined,
        { terms: [...exception.termTitles] },
      );
    }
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
