import { CustomerAccountReader } from '@finance/application/service/customer-account.reader';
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
import { ActiveSettlement } from '@finance/domain/value/settled-obligations';
import { Inject } from '@nestjs/common';
import { IQueryHandler, QueryHandler } from '@nestjs/cqrs';

import { customerNameOf, standingOf } from '../account-standing';
import { CustomerAccountListItem } from '../customer-account.read-model';
import { ListCustomerAccountsQuery } from './list-customer-accounts.query';

/**
 * The customers finance knows (area 4, the contract's
 * `GET /finance/customer-accounts`): every detail code of a pro-forma (any
 * status) or a receipt dated on or after the start date, and every one with
 * an account record — by detail code, each with its totals and flags
 * (`standingOf`). One read of the pro-formas, one of every customer's
 * receipts (never one per customer), one of the accounts and one of the
 * obligations concerned. Reading never writes.
 */
@QueryHandler(ListCustomerAccountsQuery)
export class ListCustomerAccountsHandler implements IQueryHandler<ListCustomerAccountsQuery> {
  constructor(
    @Inject(SALES_DOCUMENTS) private readonly salesDocuments: SalesDocuments,
    @Inject(FINANCE_START_DATES) private readonly startDates: FinanceStartDates,
    private readonly accounts: CustomerAccountReader,
    private readonly obligations: ProformaObligationReader,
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
    const accounts = await this.accounts.all();
    const settlements = accounts.flatMap((account) =>
      activeSettlementsOf(account),
    );
    const obligations = await this.obligations.obligationsOf([
      ...new Set([
        ...proformas.map((proforma) => proforma.reference),
        ...settlements.map((settlement) => settlement.proformaReference),
      ]),
    ]);
    const codes = new Set<string>([
      ...proformas.flatMap((proforma) =>
        proforma.customer === null ? [] : [proforma.customer.detailCode],
      ),
      ...receipts.map((receipt) => receipt.customer.detailCode),
      ...accounts.map((account) => account.detailCode()),
    ]);
    return [...codes]
      .toSorted((left, right) => left.localeCompare(right, 'en'))
      .map((code) =>
        standingOf(
          {
            proformas,
            receipts: receipts.filter(
              (receipt) => receipt.customer.detailCode === code,
            ),
            account:
              accounts.find((account) => account.detailCode() === code) ??
              CustomerAccount.opened(code),
            obligations,
            settlements,
          },
          customerNameOf(code, receipts, proformas),
        ),
      );
  }
}

/** An account's active allocations and credit spends, as the obligation settlements answer them. */
export function activeSettlementsOf(
  account: CustomerAccount,
): ActiveSettlement[] {
  return account.activeSettlements().flatMap((settlement) =>
    settlement.kind === 'credit-move'
      ? []
      : [
          {
            id: settlement.id,
            kind: settlement.kind,
            accountDetailCode: account.detailCode(),
            proformaReference: settlement.obligation!.proformaReference,
            obligationId: settlement.obligation!.obligationId,
            amount: settlement.amount,
            receiptReference: settlement.receiptReference,
            awaitedBounces:
              settlement.receiptReference === null
                ? []
                : account.awaitedBounces(settlement.receiptReference),
            at: settlement.at,
          },
        ],
  );
}
