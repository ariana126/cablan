import { CustomerAccount } from '@finance/domain/customer-account.aggregate';
import { CustomerAccountChanged } from '@finance/domain/exceptions/customer-account-changed.exception';
import { ReturnAlreadyDecided } from '@finance/domain/exceptions/return-already-decided.exception';
import { CustomerAccountRepository } from '@finance/domain/service/customer-account.repository';
import { DomainEventDispatcher, UnitOfWork } from '@framework/application';
import { PrismaService } from '@framework/infrastructure';
import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';

import {
  chequeWaitRow,
  CUSTOMER_ACCOUNT_INCLUDE,
  entryRow,
  openingObligationRow,
  receiptDecisionRow,
  returnDecisionRow,
  settlementRow,
  toAccountState,
  undoColumns,
} from './customer-account.mapper';
import { isUniqueViolation } from './unique-violation';

/**
 * Customer accounts (area 4) in `customer_account`, their settlements in
 * `customer_account_settlement` and their return decisions (area 7) in
 * `customer_account_return_decision` and their opening obligations in
 * `customer_account_opening_obligation` (each inserted once, then only undone),
 * what their receipts were decided to be for in
 * `customer_account_receipt_decision`, their waits for bounced cheques (area
 * 5) in `customer_account_cheque_wait` and their history in
 * `customer_account_entry` (all three appended).
 * Not a `PrismaEntityRepository`: a save is area 1's conditional write. The
 * row's `version` is its number of writes; a save inserts the row (a first
 * write) or updates it only where the version is still the one loaded —
 * so of two writes racing on one account the later commit finds the insert
 * taken (unique violation) or the update matching nothing, and is refused as
 * `CustomerAccountChanged`. The customer lock (design §5.8) makes such a race
 * rare; this is what refuses it when it happens. The write and its events'
 * handlers (the audit entry) share one transaction (ADR 0007). Everything on
 * `txHost.tx`.
 */
@Injectable()
export class PrismaCustomerAccountRepository extends CustomerAccountRepository {
  constructor(
    private readonly txHost: TransactionHost<
      TransactionalAdapterPrisma<PrismaService>
    >,
    private readonly dispatcher: DomainEventDispatcher,
    private readonly unitOfWork: UnitOfWork,
  ) {
    super();
  }

  /**
   * Under the customer's lock no other write of the account commits between
   * its queries; a write's first look, before the lock, reads one snapshot
   * instead (the account refuses settlements its return decisions do not
   * explain).
   */
  async find(detailCode: string): Promise<CustomerAccount | null> {
    const read = () =>
      this.txHost.tx.customerAccountRecord.findUnique({
        where: { detailCode },
        include: CUSTOMER_ACCOUNT_INCLUDE,
      });
    const row = this.txHost.isTransactionActive()
      ? await read()
      : await this.unitOfWork.readOnSnapshot(read);
    return row ? CustomerAccount.fromPersistence(toAccountState(row)) : null;
  }

  async save(account: CustomerAccount): Promise<void> {
    if (account.version() === account.loadedVersion()) return;
    await this.txHost.withTransaction(async () => {
      try {
        await this.writeRecord(account);
        await this.writeReturnDecisions(account);
        await this.writeOpeningObligations(account);
        await this.writeSettlements(account);
        await this.writeReceiptDecisions(account);
        await this.writeChequeWaits(account);
        const entries = account.entriesSinceLoad();
        const stored = account.entries().length - entries.length;
        await this.txHost.tx.customerAccountEntry.createMany({
          data: entries.map((entry, index) =>
            entryRow(account.detailCode(), entry, stored + index),
          ),
        });
      } catch (error) {
        if (isUniqueViolation(error)) {
          throw new CustomerAccountChanged(account.detailCode());
        }
        throw error;
      }
      await this.dispatcher.dispatch(account.releaseEvents());
    });
  }

  private async writeRecord(account: CustomerAccount): Promise<void> {
    const detailCode = account.detailCode();
    const data = {
      openingCredit: account.openingCredit(),
      version: account.version(),
    };
    if (account.loadedVersion() === 0) {
      await this.txHost.tx.customerAccountRecord.create({
        data: { detailCode, ...data },
      });
      return;
    }
    const { count } = await this.txHost.tx.customerAccountRecord.updateMany({
      where: { detailCode, version: account.loadedVersion() },
      data,
    });
    if (count === 0) throw new CustomerAccountChanged(detailCode);
  }

  /**
   * (Area 7) the new ones after those stored, before the settlements and
   * entries that name them; those undone since, only while still in force in
   * the store — first, so a return undone and decided again in one save
   * never looks decided twice. The row's version guard has already refused
   * another write of this account, so a unique violation here is the same
   * return decided on another one: `ReturnAlreadyDecided`.
   */
  private async writeReturnDecisions(account: CustomerAccount): Promise<void> {
    const detailCode = account.detailCode();
    for (const decision of account.returnDecisionsUndoneSinceLoad()) {
      const { count } =
        await this.txHost.tx.customerAccountReturnDecision.updateMany({
          where: { id: decision.id, detailCode, undoneAt: null },
          data: undoColumns(decision.undo),
        });
      if (count === 0) {
        throw new Error(
          `Return decision ${decision.id} of account ${detailCode} was already undone in the store`,
        );
      }
    }
    const made = account.returnDecisionsSinceLoad();
    const stored = account.returnDecisions().length - made.length;
    for (const [index, decision] of made.entries()) {
      try {
        await this.txHost.tx.customerAccountReturnDecision.create({
          data: returnDecisionRow(decision, stored + index),
        });
      } catch (error) {
        if (isUniqueViolation(error)) {
          throw new ReturnAlreadyDecided(decision.partReference);
        }
        throw error;
      }
    }
  }

  /** The new ones after those stored, before the settlements and entries that name them; those undone since, only while still active in the store. */
  private async writeOpeningObligations(
    account: CustomerAccount,
  ): Promise<void> {
    const detailCode = account.detailCode();
    const made = account.openingObligationsSinceLoad();
    const stored = account.openingObligations().length - made.length;
    await this.txHost.tx.customerAccountOpeningObligation.createMany({
      data: made.map((opening, index) =>
        openingObligationRow(detailCode, opening, stored + index),
      ),
    });
    for (const opening of account.openingObligationsUndoneSinceLoad()) {
      const { count } =
        await this.txHost.tx.customerAccountOpeningObligation.updateMany({
          where: { id: opening.id, detailCode, undoneAt: null },
          data: undoColumns(opening.undo),
        });
      if (count === 0) {
        throw new Error(
          `Opening obligation ${opening.id} of account ${detailCode} was already undone in the store`,
        );
      }
    }
  }

  /** The new ones after those stored; those undone since, only while still active in the store. */
  private async writeSettlements(account: CustomerAccount): Promise<void> {
    const detailCode = account.detailCode();
    const made = account.settlementsSinceLoad();
    const stored = account.settlements().length - made.length;
    await this.txHost.tx.customerAccountSettlement.createMany({
      data: made.map((settlement, index) =>
        settlementRow(detailCode, settlement, stored + index),
      ),
    });
    for (const settlement of account.settlementsUndoneSinceLoad()) {
      const { count } =
        await this.txHost.tx.customerAccountSettlement.updateMany({
          where: { id: settlement.id, detailCode, undoneAt: null },
          data: undoColumns(settlement.undo),
        });
      if (count === 0) {
        throw new Error(
          `Settlement ${settlement.id} of account ${detailCode} was already undone in the store`,
        );
      }
    }
  }

  /** The new ones after those stored; a stored one never changes. */
  private async writeReceiptDecisions(account: CustomerAccount): Promise<void> {
    const made = account.decisionsSinceLoad();
    const stored = account.triageDecisions().length - made.length;
    await this.txHost.tx.customerAccountReceiptDecision.createMany({
      data: made.map((decision, index) =>
        receiptDecisionRow(account.detailCode(), decision, stored + index),
      ),
    });
  }

  /** The new ones after those stored; a stored one never changes. */
  private async writeChequeWaits(account: CustomerAccount): Promise<void> {
    const made = account.chequeWaitsSinceLoad();
    const stored = account.chequeWaits().length - made.length;
    await this.txHost.tx.customerAccountChequeWait.createMany({
      data: made.map((wait, index) =>
        chequeWaitRow(account.detailCode(), wait, stored + index),
      ),
    });
  }
}
