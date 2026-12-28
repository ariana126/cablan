import { ChequeController } from '@finance/infrastructure/http/controllers/cheque/cheque.controller';
import { CustomerAccountController } from '@finance/infrastructure/http/controllers/customer-account/customer-account.controller';
import { FollowUpController } from '@finance/infrastructure/http/controllers/follow-up/follow-up.controller';
import { InvoiceController } from '@finance/infrastructure/http/controllers/invoice/invoice.controller';
import { ProformaController } from '@finance/infrastructure/http/controllers/proforma/proforma.controller';
import { ReceiptTriageController } from '@finance/infrastructure/http/controllers/receipt-triage/receipt-triage.controller';
import { SalesPlanController } from '@finance/infrastructure/http/controllers/sales-plan/sales-plan.controller';

export const Controllers = [
  ProformaController,
  InvoiceController,
  CustomerAccountController,
  SalesPlanController,
  FollowUpController,
  ChequeController,
  ReceiptTriageController,
];
