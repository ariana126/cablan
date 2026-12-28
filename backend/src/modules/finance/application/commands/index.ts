import { AllocateReceiptHandler } from '@finance/application/commands/allocate-receipt/allocate-receipt.handler';
import { AllocateReceiptToSalesHandler } from '@finance/application/commands/allocate-receipt-to-sales/allocate-receipt-to-sales.handler';
import { AwaitChequeHandler } from '@finance/application/commands/await-cheque/await-cheque.handler';
import { ConvertInvoiceHandler } from '@finance/application/commands/convert-invoice/convert-invoice.handler';
import { DecideReturnHandler } from '@finance/application/commands/decide-return/decide-return.handler';
import { LinkProformaHandler } from '@finance/application/commands/link-proforma/link-proforma.handler';
import { MoveProformaHandler } from '@finance/application/commands/move-proforma/move-proforma.handler';
import { MoveToCreditHandler } from '@finance/application/commands/move-to-credit/move-to-credit.handler';
import { RecordOpeningObligationsHandler } from '@finance/application/commands/record-opening-obligations/record-opening-obligations.handler';
import { RemoveInvoiceTermsHandler } from '@finance/application/commands/remove-invoice-terms/remove-invoice-terms.handler';
import { RemoveProformaLinkHandler } from '@finance/application/commands/remove-proforma-link/remove-proforma-link.handler';
import { ReturnChequeHandler } from '@finance/application/commands/return-cheque/return-cheque.handler';
import { SaveDeliveriesHandler } from '@finance/application/commands/save-deliveries/save-deliveries.handler';
import { SaveInvoiceTermsHandler } from '@finance/application/commands/save-invoice-terms/save-invoice-terms.handler';
import { SaveSettlementTermsHandler } from '@finance/application/commands/save-settlement-terms/save-settlement-terms.handler';
import { SetAsideReceiptHandler } from '@finance/application/commands/set-aside-receipt/set-aside-receipt.handler';
import { SetOpeningCreditHandler } from '@finance/application/commands/set-opening-credit/set-opening-credit.handler';
import { SpendCreditHandler } from '@finance/application/commands/spend-credit/spend-credit.handler';
import { UndoConversionHandler } from '@finance/application/commands/undo-conversion/undo-conversion.handler';
import { UndoOpeningObligationHandler } from '@finance/application/commands/undo-opening-obligation/undo-opening-obligation.handler';
import { UndoReturnHandler } from '@finance/application/commands/undo-return/undo-return.handler';
import { UndoSettlementHandler } from '@finance/application/commands/undo-settlement/undo-settlement.handler';

export const CommandHandlers = [
  MoveProformaHandler,
  SaveSettlementTermsHandler,
  SaveDeliveriesHandler,
  ConvertInvoiceHandler,
  UndoConversionHandler,
  AllocateReceiptHandler,
  MoveToCreditHandler,
  SpendCreditHandler,
  UndoSettlementHandler,
  SetOpeningCreditHandler,
  ReturnChequeHandler,
  AwaitChequeHandler,
  SaveInvoiceTermsHandler,
  RemoveInvoiceTermsHandler,
  DecideReturnHandler,
  UndoReturnHandler,
  LinkProformaHandler,
  RemoveProformaLinkHandler,
  AllocateReceiptToSalesHandler,
  SetAsideReceiptHandler,
  RecordOpeningObligationsHandler,
  UndoOpeningObligationHandler,
];
