import { GetConversionProposalHandler } from '@finance/application/queries/get-conversion-proposal/get-conversion-proposal.handler';
import { GetCustomerAccountHandler } from '@finance/application/queries/get-customer-account/get-customer-account.handler';
import { GetInvoiceHandler } from '@finance/application/queries/get-invoice/get-invoice.handler';
import { GetProformaHandler } from '@finance/application/queries/get-proforma/get-proforma.handler';
import { GetProformaLinesHandler } from '@finance/application/queries/get-proforma-lines/get-proforma-lines.handler';
import { GetReceiptTriageHistoryHandler } from '@finance/application/queries/get-receipt-triage-history/get-receipt-triage-history.handler';
import { GetSalesPlanHandler } from '@finance/application/queries/get-sales-plan/get-sales-plan.handler';
import { ListChequesHandler } from '@finance/application/queries/list-cheques/list-cheques.handler';
import { ListCustomerAccountsHandler } from '@finance/application/queries/list-customer-accounts/list-customer-accounts.handler';
import { ListFollowUpsHandler } from '@finance/application/queries/list-follow-ups/list-follow-ups.handler';
import { ListInvoicesHandler } from '@finance/application/queries/list-invoices/list-invoices.handler';
import { ListLinkCandidatesHandler } from '@finance/application/queries/list-link-candidates/list-link-candidates.handler';
import { ListProformasHandler } from '@finance/application/queries/list-proformas/list-proformas.handler';
import { ListReceiptTriageHandler } from '@finance/application/queries/list-receipt-triage/list-receipt-triage.handler';

export const QueryHandlers = [
  ListProformasHandler,
  GetProformaHandler,
  GetProformaLinesHandler,
  GetConversionProposalHandler,
  ListCustomerAccountsHandler,
  GetCustomerAccountHandler,
  GetSalesPlanHandler,
  ListInvoicesHandler,
  GetInvoiceHandler,
  ListLinkCandidatesHandler,
  ListFollowUpsHandler,
  ListChequesHandler,
  ListReceiptTriageHandler,
  GetReceiptTriageHistoryHandler,
];
