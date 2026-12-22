import { GetConversionProposalHandler } from '@finance/application/queries/get-conversion-proposal/get-conversion-proposal.handler';
import { GetCustomerAccountHandler } from '@finance/application/queries/get-customer-account/get-customer-account.handler';
import { GetProformaHandler } from '@finance/application/queries/get-proforma/get-proforma.handler';
import { GetSalesPlanHandler } from '@finance/application/queries/get-sales-plan/get-sales-plan.handler';
import { ListCustomerAccountsHandler } from '@finance/application/queries/list-customer-accounts/list-customer-accounts.handler';
import { ListProformasHandler } from '@finance/application/queries/list-proformas/list-proformas.handler';

export const QueryHandlers = [
  ListProformasHandler,
  GetProformaHandler,
  GetConversionProposalHandler,
  ListCustomerAccountsHandler,
  GetCustomerAccountHandler,
  GetSalesPlanHandler,
];
