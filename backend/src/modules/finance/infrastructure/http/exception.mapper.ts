import {
  CustomerAccountNotFound,
  ProformaInvoiceNotFound,
  ProformaNotFound,
} from '@finance/application/exceptions';
import { ApprovalDateBeforeProforma } from '@finance/domain/exceptions/approval-date-before-proforma.exception';
import { ApprovalDateInFuture } from '@finance/domain/exceptions/approval-date-in-future.exception';
import { BouncedChequeUnused } from '@finance/domain/exceptions/bounced-cheque-unused.exception';
import { ChequeAlreadyAwaiting } from '@finance/domain/exceptions/cheque-already-awaiting.exception';
import { ChequeIsBounced } from '@finance/domain/exceptions/cheque-is-bounced.exception';
import { ChequeNotBounced } from '@finance/domain/exceptions/cheque-not-bounced.exception';
import { ConversionFirmAmountZero } from '@finance/domain/exceptions/conversion-firm-amount-zero.exception';
import { ConversionFirmTotalMismatch } from '@finance/domain/exceptions/conversion-firm-total-mismatch.exception';
import { ConversionForecastBelowZero } from '@finance/domain/exceptions/conversion-forecast-below-zero.exception';
import { ConversionRowsInvalid } from '@finance/domain/exceptions/conversion-rows-invalid.exception';
import { ConversionShrinkTotalMismatch } from '@finance/domain/exceptions/conversion-shrink-total-mismatch.exception';
import { CreditAlreadySpent } from '@finance/domain/exceptions/credit-already-spent.exception';
import { CreditBalanceExceeded } from '@finance/domain/exceptions/credit-balance-exceeded.exception';
import { CreditBalanceNegative } from '@finance/domain/exceptions/credit-balance-negative.exception';
import { CustomerAccountChanged } from '@finance/domain/exceptions/customer-account-changed.exception';
import { DeliveryDateBeforeProforma } from '@finance/domain/exceptions/delivery-date-before-proforma.exception';
import { DeliveryInUse } from '@finance/domain/exceptions/delivery-in-use.exception';
import { InvoiceAgreementChanged } from '@finance/domain/exceptions/invoice-agreement-changed.exception';
import { InvoiceAlreadyConverted } from '@finance/domain/exceptions/invoice-already-converted.exception';
import { InvoiceAmountChanged } from '@finance/domain/exceptions/invoice-amount-changed.exception';
import { InvoiceAmountZero } from '@finance/domain/exceptions/invoice-amount-zero.exception';
import { InvoiceConversionNotFound } from '@finance/domain/exceptions/invoice-conversion-not-found.exception';
import { InvoiceHasOwnTerms } from '@finance/domain/exceptions/invoice-has-own-terms.exception';
import { InvoiceObligationNotFound } from '@finance/domain/exceptions/invoice-obligation-not-found.exception';
import { InvoiceReturnDecided } from '@finance/domain/exceptions/invoice-return-decided.exception';
import { InvoiceSettledFromAnotherAccount } from '@finance/domain/exceptions/invoice-settled-from-another-account.exception';
import { InvoiceStillConverted } from '@finance/domain/exceptions/invoice-still-converted.exception';
import { InvoiceTermDueBeforeInvoice } from '@finance/domain/exceptions/invoice-term-due-before-invoice.exception';
import { InvoiceTermsMissing } from '@finance/domain/exceptions/invoice-terms-missing.exception';
import { InvoiceTermsTotalMismatch } from '@finance/domain/exceptions/invoice-terms-total-mismatch.exception';
import { LinkedProformaNotFound } from '@finance/domain/exceptions/linked-proforma-not-found.exception';
import { LinkedProformaOfAnotherCustomer } from '@finance/domain/exceptions/linked-proforma-of-another-customer.exception';
import { ObligationAmountExceeded } from '@finance/domain/exceptions/obligation-amount-exceeded.exception';
import { ObligationNotFirm } from '@finance/domain/exceptions/obligation-not-firm.exception';
import { ObligationNotFound } from '@finance/domain/exceptions/obligation-not-found.exception';
import { ObligationOfAnotherCustomer } from '@finance/domain/exceptions/obligation-of-another-customer.exception';
import { ObligationSettled } from '@finance/domain/exceptions/obligation-settled.exception';
import { ObligationsMismatch } from '@finance/domain/exceptions/obligations-mismatch.exception';
import { OpeningObligationAlreadyUndone } from '@finance/domain/exceptions/opening-obligation-already-undone.exception';
import { OpeningObligationAmountZero } from '@finance/domain/exceptions/opening-obligation-amount-zero.exception';
import { OpeningObligationNotFound } from '@finance/domain/exceptions/opening-obligation-not-found.exception';
import { ProformaAlreadyLinked } from '@finance/domain/exceptions/proforma-already-linked.exception';
import { ProformaAlreadyReplaced } from '@finance/domain/exceptions/proforma-already-replaced.exception';
import { ProformaChanged } from '@finance/domain/exceptions/proforma-changed.exception';
import { ProformaChequeBounced } from '@finance/domain/exceptions/proforma-cheque-bounced.exception';
import { ProformaEndingChanged } from '@finance/domain/exceptions/proforma-ending-changed.exception';
import { ProformaExpired } from '@finance/domain/exceptions/proforma-expired.exception';
import { ProformaHasConvertedInvoices } from '@finance/domain/exceptions/proforma-has-converted-invoices.exception';
import { ProformaHasUnconvertedInvoices } from '@finance/domain/exceptions/proforma-has-unconverted-invoices.exception';
import { ProformaLinkCircular } from '@finance/domain/exceptions/proforma-link-circular.exception';
import { ProformaLinkNotFound } from '@finance/domain/exceptions/proforma-link-not-found.exception';
import { ProformaMoveNotAllowed } from '@finance/domain/exceptions/proforma-move-not-allowed.exception';
import { ProformaNotApproved } from '@finance/domain/exceptions/proforma-not-approved.exception';
import { ProformaNotLinkable } from '@finance/domain/exceptions/proforma-not-linkable.exception';
import { ProformaReplaced } from '@finance/domain/exceptions/proforma-replaced.exception';
import { ProformaSettledFromAnotherAccount } from '@finance/domain/exceptions/proforma-settled-from-another-account.exception';
import { ProformaStatusChanged } from '@finance/domain/exceptions/proforma-status-changed.exception';
import { ProformaVoid } from '@finance/domain/exceptions/proforma-void.exception';
import { ProformaWithoutDetailCode } from '@finance/domain/exceptions/proforma-without-detail-code.exception';
import { ReasonRequired } from '@finance/domain/exceptions/reason-required.exception';
import { ReceiptAlreadySetAside } from '@finance/domain/exceptions/receipt-already-set-aside.exception';
import { ReceiptAlreadyToSales } from '@finance/domain/exceptions/receipt-already-to-sales.exception';
import { ReceiptAmountExceeded } from '@finance/domain/exceptions/receipt-amount-exceeded.exception';
import { ReceiptHasSettlements } from '@finance/domain/exceptions/receipt-has-settlements.exception';
import { ReceiptNotFound } from '@finance/domain/exceptions/receipt-not-found.exception';
import { ReceiptNotToSales } from '@finance/domain/exceptions/receipt-not-to-sales.exception';
import { ReturnAlreadyDecided } from '@finance/domain/exceptions/return-already-decided.exception';
import { ReturnAmountChanged } from '@finance/domain/exceptions/return-amount-changed.exception';
import { ReturnBeforeStart } from '@finance/domain/exceptions/return-before-start.exception';
import { ReturnChequeUndecided } from '@finance/domain/exceptions/return-cheque-undecided.exception';
import { ReturnDecisionNotFound } from '@finance/domain/exceptions/return-decision-not-found.exception';
import { ReturnForecastAmountInvalid } from '@finance/domain/exceptions/return-forecast-amount-invalid.exception';
import { ReturnForecastBeforeReturn } from '@finance/domain/exceptions/return-forecast-before-return.exception';
import { ReturnInvoiceNotConverted } from '@finance/domain/exceptions/return-invoice-not-converted.exception';
import { ReturnInvoiceWithoutTerms } from '@finance/domain/exceptions/return-invoice-without-terms.exception';
import { ReturnNotFound } from '@finance/domain/exceptions/return-not-found.exception';
import { ReturnReductionMismatch } from '@finance/domain/exceptions/return-reduction-mismatch.exception';
import { ReturnedForecastConverted } from '@finance/domain/exceptions/returned-forecast-converted.exception';
import { SalesDataUnavailable } from '@finance/domain/exceptions/sales-data-unavailable.exception';
import { SalesInvoiceAmountChanged } from '@finance/domain/exceptions/sales-invoice-amount-changed.exception';
import { SalesInvoiceNotFound } from '@finance/domain/exceptions/sales-invoice-not-found.exception';
import { SalesPlanRangeInvalid } from '@finance/domain/exceptions/sales-plan-range-invalid.exception';
import { SalesPlanRangeTooLong } from '@finance/domain/exceptions/sales-plan-range-too-long.exception';
import { SettlementAlreadyUndone } from '@finance/domain/exceptions/settlement-already-undone.exception';
import { SettlementAmountZero } from '@finance/domain/exceptions/settlement-amount-zero.exception';
import { SettlementDeliveryNotFound } from '@finance/domain/exceptions/settlement-delivery-not-found.exception';
import { SettlementDueDateBeforeProforma } from '@finance/domain/exceptions/settlement-due-date-before-proforma.exception';
import { SettlementNotEditable } from '@finance/domain/exceptions/settlement-not-editable.exception';
import { SettlementNotFound } from '@finance/domain/exceptions/settlement-not-found.exception';
import { SettlementPrepaymentDueBasis } from '@finance/domain/exceptions/settlement-prepayment-due-basis.exception';
import { SettlementProformaNotFound } from '@finance/domain/exceptions/settlement-proforma-not-found.exception';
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
  returnReductionMismatchDetail,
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
  [ReasonRequired, FINANCE_PROBLEMS.proformaMoveReasonRequired],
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
  // Area 4.
  [CustomerAccountNotFound, FINANCE_PROBLEMS.customerAccountNotFound],
  [CustomerAccountChanged, FINANCE_PROBLEMS.customerAccountChanged],
  [ReceiptNotFound, FINANCE_PROBLEMS.receiptNotFound],
  [ReceiptNotToSales, FINANCE_PROBLEMS.receiptNotToSales],
  [ObligationNotFound, FINANCE_PROBLEMS.obligationNotFound],
  [InvoiceObligationNotFound, FINANCE_PROBLEMS.invoiceObligationNotFound],
  [
    InvoiceSettledFromAnotherAccount,
    FINANCE_PROBLEMS.invoiceSettledFromAnotherAccount,
  ],
  [ObligationOfAnotherCustomer, FINANCE_PROBLEMS.obligationOfAnotherCustomer],
  [ObligationNotFirm, FINANCE_PROBLEMS.obligationNotFirm],
  [
    ProformaSettledFromAnotherAccount,
    FINANCE_PROBLEMS.proformaSettledFromAnotherAccount,
  ],
  [SettlementAmountZero, FINANCE_PROBLEMS.settlementAmountZero],
  [ReceiptAmountExceeded, FINANCE_PROBLEMS.receiptAmountExceeded],
  [ObligationAmountExceeded, FINANCE_PROBLEMS.obligationAmountExceeded],
  [CreditBalanceExceeded, FINANCE_PROBLEMS.creditBalanceExceeded],
  [SettlementNotFound, FINANCE_PROBLEMS.settlementNotFound],
  [SettlementAlreadyUndone, FINANCE_PROBLEMS.settlementAlreadyUndone],
  [CreditAlreadySpent, FINANCE_PROBLEMS.creditAlreadySpent],
  [ReceiptHasSettlements, FINANCE_PROBLEMS.receiptHasSettlements],
  [ReceiptAlreadySetAside, FINANCE_PROBLEMS.receiptAlreadySetAside],
  [ReceiptAlreadyToSales, FINANCE_PROBLEMS.receiptAlreadyToSales],
  [ChequeIsBounced, FINANCE_PROBLEMS.chequeBounced],
  [ChequeNotBounced, FINANCE_PROBLEMS.chequeNotBounced],
  [BouncedChequeUnused, FINANCE_PROBLEMS.bouncedChequeUnused],
  [ChequeAlreadyAwaiting, FINANCE_PROBLEMS.chequeAlreadyAwaiting],
  [CreditBalanceNegative, FINANCE_PROBLEMS.creditBalanceNegative],
  [ObligationSettled, FINANCE_PROBLEMS.obligationSettled],
  // Opening obligations.
  [OpeningObligationAmountZero, FINANCE_PROBLEMS.openingObligationAmountZero],
  [OpeningObligationNotFound, FINANCE_PROBLEMS.openingObligationNotFound],
  [
    OpeningObligationAlreadyUndone,
    FINANCE_PROBLEMS.openingObligationAlreadyUndone,
  ],
  // Area 3b.
  [SalesInvoiceNotFound, FINANCE_PROBLEMS.salesInvoiceNotFound],
  [InvoiceAgreementChanged, FINANCE_PROBLEMS.invoiceAgreementChanged],
  [SalesInvoiceAmountChanged, FINANCE_PROBLEMS.salesInvoiceAmountChanged],
  [InvoiceStillConverted, FINANCE_PROBLEMS.invoiceStillConverted],
  [InvoiceHasOwnTerms, FINANCE_PROBLEMS.invoiceHasOwnTerms],
  [InvoiceTermsMissing, FINANCE_PROBLEMS.invoiceTermsMissing],
  [InvoiceTermDueBeforeInvoice, FINANCE_PROBLEMS.invoiceTermDueBeforeInvoice],
  [InvoiceTermsTotalMismatch, FINANCE_PROBLEMS.invoiceTermsTotalMismatch],
  // Area 6.
  [SalesPlanRangeInvalid, FINANCE_PROBLEMS.salesPlanRangeInvalid],
  [SalesPlanRangeTooLong, FINANCE_PROBLEMS.salesPlanRangeTooLong],
  // Area 7.
  [ReturnNotFound, FINANCE_PROBLEMS.returnNotFound],
  [ReturnAmountChanged, FINANCE_PROBLEMS.returnAmountChanged],
  [ReturnAlreadyDecided, FINANCE_PROBLEMS.returnAlreadyDecided],
  [ReturnBeforeStart, FINANCE_PROBLEMS.returnBeforeStart],
  [ReturnInvoiceNotConverted, FINANCE_PROBLEMS.returnInvoiceNotConverted],
  [ReturnInvoiceWithoutTerms, FINANCE_PROBLEMS.returnInvoiceWithoutTerms],
  [ReturnChequeUndecided, FINANCE_PROBLEMS.returnChequeUndecided],
  [ReturnReductionMismatch, FINANCE_PROBLEMS.returnReductionMismatch],
  [ReturnForecastAmountInvalid, FINANCE_PROBLEMS.returnForecastAmountInvalid],
  [ReturnForecastBeforeReturn, FINANCE_PROBLEMS.returnForecastBeforeReturn],
  [ReturnDecisionNotFound, FINANCE_PROBLEMS.returnDecisionNotFound],
  [ReturnedForecastConverted, FINANCE_PROBLEMS.returnedForecastConverted],
  [InvoiceReturnDecided, FINANCE_PROBLEMS.invoiceReturnDecided],
  // A row naming a pro-forma not in the sales data now: area 1's problem.
  [SettlementProformaNotFound, FINANCE_PROBLEMS.proformaNotFound],
  [
    ProformaHasUnconvertedInvoices,
    FINANCE_PROBLEMS.proformaHasUnconvertedInvoices,
  ],
  [ProformaChequeBounced, FINANCE_PROBLEMS.proformaChequeBounced],
  [ProformaWithoutDetailCode, FINANCE_PROBLEMS.proformaWithoutDetailCode],
  [ProformaEndingChanged, FINANCE_PROBLEMS.proformaEndingChanged],
  [ProformaReplaced, FINANCE_PROBLEMS.proformaReplaced],
  [ProformaNotLinkable, FINANCE_PROBLEMS.proformaNotLinkable],
  [ProformaAlreadyLinked, FINANCE_PROBLEMS.proformaAlreadyLinked],
  [LinkedProformaNotFound, FINANCE_PROBLEMS.linkedProformaNotFound],
  [
    LinkedProformaOfAnotherCustomer,
    FINANCE_PROBLEMS.linkedProformaOfAnotherCustomer,
  ],
  [ProformaLinkCircular, FINANCE_PROBLEMS.proformaLinkCircular],
  [ProformaAlreadyReplaced, FINANCE_PROBLEMS.proformaAlreadyReplaced],
  [ProformaVoid, FINANCE_PROBLEMS.proformaVoid],
  [ProformaLinkNotFound, FINANCE_PROBLEMS.proformaLinkNotFound],
];

/**
 * Finance's problems, each `detail` the Persian sentence the user reads —
 * built from the exception where it names a delivery or a return's required
 * total (and, for
 * `delivery-in-use`, the terms naming it, also sent as `terms`); area 4's
 * `obligation-settled` sends the settled obligations' titles as
 * `obligations`.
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
    if (exception instanceof ReturnReductionMismatch) {
      return new ProblemDetail(
        problem.type,
        problem.title,
        problem.status,
        returnReductionMismatchDetail(exception.required),
      );
    }
    if (exception instanceof ObligationSettled) {
      return new ProblemDetail(
        problem.type,
        problem.title,
        problem.status,
        problem.detail,
        undefined,
        { obligations: [...exception.titles] },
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
