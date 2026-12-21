import { CustomerAccountReader } from '@finance/application/service/customer-account.reader';
import {
  CustomerAccount,
  CustomerAccountState,
} from '@finance/domain/customer-account.aggregate';
import { CustomerAccountChanged } from '@finance/domain/exceptions/customer-account-changed.exception';
import { CustomerAccountRepository } from '@finance/domain/service/customer-account.repository';
import { ObligationSettlements } from '@finance/domain/service/obligation-settlements.port';
import {
  AccountSettlementView,
  StoredAccountSettlement,
} from '@finance/domain/value/account-settlement';
import { SetAsideView, StoredSetAside } from '@finance/domain/value/set-aside';
import { ActiveSettlement } from '@finance/domain/value/settled-obligations';
import { DomainEvent } from '@framework/domain';

/**
 * The customer accounts in memory, for unit specs — the write side, the
 * reader and the obligation settlements in one. A save refuses a lost update
 * as the Prisma one will (`CustomerAccountChanged`): the stored account must
 * be at exactly the version the saved one was loaded at.
 */
export class InMemoryCustomerAccountRepository
  extends CustomerAccountRepository
  implements CustomerAccountReader, ObligationSettlements
{
  private readonly records = new Map<string, CustomerAccountState>();
  public readonly dispatched: DomainEvent[] = [];
  public saves = 0;
  private concurrentCommit: (() => CustomerAccount) | null = null;

  /** Before the next save, another write commits the account `commit` makes — one that won the race. */
  commitsBeforeNextSave(commit: () => CustomerAccount): void {
    this.concurrentCommit = commit;
  }

  /** Stores `account` as it stands, as if saved earlier (events left as they are). */
  holds(account: CustomerAccount): this {
    this.keep(account);
    return this;
  }

  find(detailCode: string): Promise<CustomerAccount | null> {
    const state = this.records.get(detailCode);
    return Promise.resolve(
      state ? CustomerAccount.fromPersistence(state) : null,
    );
  }

  save(account: CustomerAccount): Promise<void> {
    const concurrent = this.concurrentCommit;
    this.concurrentCommit = null;
    if (concurrent !== null) this.keep(concurrent());
    const stored = this.records.get(account.detailCode());
    const storedVersion = stored?.version ?? 0;
    if (storedVersion !== account.loadedVersion()) {
      return Promise.reject(new CustomerAccountChanged(account.detailCode()));
    }
    this.keep(account);
    this.saves += 1;
    this.dispatched.push(...account.releaseEvents());
    return Promise.resolve();
  }

  all(): Promise<CustomerAccount[]> {
    return Promise.resolve(
      [...this.records.values()].map((state) =>
        CustomerAccount.fromPersistence(state),
      ),
    );
  }

  activeOn(proformaReferences: readonly string[]): Promise<ActiveSettlement[]> {
    const asked = new Set(proformaReferences);
    return Promise.resolve(
      [...this.records.values()].flatMap((state) =>
        CustomerAccount.fromPersistence(state)
          .activeSettlements()
          .filter(
            (settlement) =>
              settlement.kind !== 'credit-move' &&
              asked.has(settlement.obligation!.proformaReference),
          )
          .map(
            (settlement): ActiveSettlement => ({
              id: settlement.id,
              kind: settlement.kind as ActiveSettlement['kind'],
              accountDetailCode: state.detailCode,
              proformaReference: settlement.obligation!.proformaReference,
              obligationId: settlement.obligation!.obligationId,
              amount: settlement.amount,
              receiptReference: settlement.receiptReference,
              at: settlement.at,
            }),
          ),
      ),
    );
  }

  private keep(account: CustomerAccount): void {
    this.records.set(account.detailCode(), {
      detailCode: account.detailCode(),
      openingCredit: account.openingCredit(),
      version: account.version(),
      settlements: account.settlements().map((view) => storedSettlement(view)),
      setAsides: account.setAsides().map((view) => storedSetAside(view)),
      entries: [...account.entries()],
    });
  }
}

/** A settlement as stored: its frozen view without the derived `active`. */
function storedSettlement(
  view: AccountSettlementView,
): StoredAccountSettlement {
  return {
    id: view.id,
    kind: view.kind,
    receiptReference: view.receiptReference,
    obligation: view.obligation,
    amount: view.amount,
    by: view.by,
    at: view.at,
    version: view.version,
    undo: view.undo,
  };
}

function storedSetAside(view: SetAsideView): StoredSetAside {
  return {
    id: view.id,
    receiptReference: view.receiptReference,
    setAside: view.setAside,
    broughtBack: view.broughtBack,
  };
}
