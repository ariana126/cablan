import { CustomerAccountController } from '@finance/infrastructure/http/controllers/customer-account/customer-account.controller';
import { InvoiceController } from '@finance/infrastructure/http/controllers/invoice/invoice.controller';
import { ProformaController } from '@finance/infrastructure/http/controllers/proforma/proforma.controller';
import { SalesPlanController } from '@finance/infrastructure/http/controllers/sales-plan/sales-plan.controller';

export const Controllers = [
  ProformaController,
  InvoiceController,
  CustomerAccountController,
  SalesPlanController,
];
