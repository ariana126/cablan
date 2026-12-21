import { ConvertInvoiceHandler } from '@finance/application/commands/convert-invoice/convert-invoice.handler';
import { MoveProformaHandler } from '@finance/application/commands/move-proforma/move-proforma.handler';
import { SaveDeliveriesHandler } from '@finance/application/commands/save-deliveries/save-deliveries.handler';
import { SaveSettlementTermsHandler } from '@finance/application/commands/save-settlement-terms/save-settlement-terms.handler';
import { UndoConversionHandler } from '@finance/application/commands/undo-conversion/undo-conversion.handler';

export const CommandHandlers = [
  MoveProformaHandler,
  SaveSettlementTermsHandler,
  SaveDeliveriesHandler,
  ConvertInvoiceHandler,
  UndoConversionHandler,
];
