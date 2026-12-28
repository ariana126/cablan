import { CustomerAccountReader } from '@finance/application/service/customer-account.reader';
import { InvoiceAgreementReader } from '@finance/application/service/invoice-agreement.reader';
import { ProformaObligationReader } from '@finance/application/service/proforma-obligation.reader';
import { CustomerAccount } from '@finance/domain/customer-account.aggregate';
import {
  FINANCE_START_DATES,
  type FinanceStartDates,
} from '@finance/domain/service/finance-start-dates.port';
import {
  SALES_DOCUMENTS,
  type SalesDocuments,
} from '@finance/domain/service/sales-documents.port';
import { receiptsToSales } from '@finance/domain/value/receipts-to-sales';
import { ActiveSettlement } from '@finance/domain/value/settled-obligations';
import { Inject } from '@nestjs/common';
import { IQueryHandler, QueryHandler } from '@nestjs/cqrs';

import { AccountDocuments, accountObligations } from '../account-obligations';
import { customerNameOf, standingOf } from '../account-standing';
import { CustomerAccountListItem } from '../customer-account.read-model';
import { groupedBy } from '../grouped-by';
import { SalesReturns } from '../sales-returns';
import { ListCustomerAccountsQuery } from './list-customer-accounts.query';

/**
 * The customers finance knows (area 4, the contract's
 * `GET /finance/customer-accounts`): every detail code of a pro-forma (any
 * status), a receipt allocated to sales or (area 3b) an invoice with terms in
 * force dated on or after the start date, or (area 7) a sales return, and
 * every one whose account holds anything but the treasurer's triage
 * (`hasSalesWrites`) — by detail code, each with its totals and flags
 * (`standingOf`). One read of the pro-formas, one of every customer's
 * receipts (never one per customer), one of every sales return, one of the invoices with terms (none
 * when none has), one of the accounts and one of the obligations concerned. Reading never writes.
 */
@QueryHandler(ListCustomerAccountsQuery)
export class ListCustomerAccountsHandler implements IQueryHandler<ListCustomerAccountsQuery> {
  constructor(
    @Inject(SALES_DOCUMENTS) private readonly salesDocuments: SalesDocuments,
    @Inject(FINANCE_START_DATES) private readonly startDates: FinanceStartDates,
    private readonly accounts: CustomerAccountReader,
    private readonly obligations: ProformaObligationReader,
    private readonly agreements: InvoiceAgreementReader,
  ) {}

  async execute(): Promise<CustomerAccountListItem[]> {
    const start = this.startDates.current();
    const allProformas = await this.salesDocuments.proformasSince(start);
    const proformas = allProformas.filter((proforma) =>
      start.includes(proforma.date),
    );
    const allReceipts = await this.salesDocuments.receiptsSince(start);
    const receipts = allReceipts.filter((receipt) =>
      start.includes(receipt.date),
    );
    const heldBy = groupedBy(receipts, ({ customer }) => customer.detailCode);
    const receiptsOf = (code: string) => heldBy.get(code) ?? [];
    const parts = await this.salesDocuments.returnsSince(start);
    const accounts = await this.accounts.all();
    const accountOf = new Map(
      accounts.map((account) => [account.detailCode(), account]),
    );
    const decisions = accounts.flatMap((account) =>
      account.returnDecisions().filter((decision) => decision.inForce),
    );
    const settlements = accounts.flatMap((account) =>
      activeSettlementsOf(account),
    );
    const agreements = await this.agreements.withTerms();
    const allInvoices =
      agreements.length === 0
        ? []
        : await this.salesDocuments.invoicesByReferences(
            agreements.map((agreement) => agreement.reference),
            start,
          );
    const invoices = allInvoices.filter((invoice) =>
      start.includes(invoice.date),
    );
    const proformaObligations = await this.obligations.obligationsOf([
      ...new Set([
        ...proformas.map((proforma) => proforma.reference),
        ...settlements.flatMap(({ source }) =>
          source.document === 'proforma' ? [source.reference] : [],
        ),
        ...decisions.flatMap(({ proformaReference }) =>
          proformaReference === null ? [] : [proformaReference],
        ),
      ]),
    ]);
    const documents = new AccountDocuments(proformas, invoices);
    const obligations = accountObligations(proformaObligations, agreements);
    const returns = new SalesReturns({
      start,
      parts,
      decisions,
      obligations,
      settlements,
    });
    const returned = parts.filter((part) => start.includes(part.date));
    const codes = new Set<string>([
      ...[...proformas, ...invoices, ...returned].flatMap(({ customer }) =>
        customer === null ? [] : [customer.detailCode],
      ),
      ...accounts
        .filter(
          (account) =>
            account.hasSalesWrites() ||
            receiptsToSales(receiptsOf(account.detailCode()), account).length >
              0,
        )
        .map((account) => account.detailCode()),
    ]);
    return [...codes]
      .toSorted((left, right) => left.localeCompare(right, 'en'))
      .map((code) =>
        standingOf(
          {
            documents,
            receipts: receiptsToSales(
              receiptsOf(code),
              accountOf.get(code) ?? null,
            ),
            account: accountOf.get(code) ?? CustomerAccount.opened(code),
            obligations,
            settlements,
            returns: returns
              .ofAccount(code)
              .flatMap((each) => returns.flagsOf(each)),
          },
          customerNameOf(code, receiptsOf(code), [
            ...proformas,
            ...invoices,
            ...returned,
          ]),
        ),
      );
  }
}

/** An account's active allocations, credit spends and returns (area 7), as the obligation settlements answer them. */
export function activeSettlementsOf(
  account: CustomerAccount,
): ActiveSettlement[] {
  return account.activeSettlements().flatMap((settlement) =>
    settlement.kind === 'credit-move' || settlement.kind === 'return-credit'
      ? []
      : [
          {
            id: settlement.id,
            kind: settlement.kind,
            accountDetailCode: account.detailCode(),
            source: settlement.obligation!.source,
            obligationId: settlement.obligation!.obligationId,
            amount: settlement.amount,
            receiptReference: settlement.receiptReference,
            awaitedBounces:
              settlement.receiptReference === null
                ? []
                : account.awaitedBounces(settlement.receiptReference),
            returnDecisionId: settlement.returnDecisionId,
            at: settlement.at,
          },
        ],
  );
}
