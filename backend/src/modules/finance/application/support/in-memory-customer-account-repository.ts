import { activeSettlementsOf } from '@finance/application/queries/list-customer-accounts/list-customer-accounts.handler';
import { CustomerAccountReader } from '@finance/application/service/customer-account.reader';
import {
  ReturnDecisionReader,
  ReturnDecisionRow,
} from '@finance/application/service/return-decision.reader';
import {
  CustomerAccount,
  CustomerAccountState,
} from '@finance/domain/customer-account.aggregate';
import { CustomerAccountChanged } from '@finance/domain/exceptions/customer-account-changed.exception';
import { ReturnAlreadyDecided } from '@finance/domain/exceptions/return-already-decided.exception';
import { CustomerAccountRepository } from '@finance/domain/service/customer-account.repository';
import { ObligationSettlements } from '@finance/domain/service/obligation-settlements.port';
import {
  ObligationSource,
  sameSource,
} from '@finance/domain/value/account-amounts';
import {
  AccountSettlementView,
  StoredAccountSettlement,
} from '@finance/domain/value/account-settlement';
import { SetAsideView, StoredSetAside } from '@finance/domain/value/set-aside';
import { ActiveSettlement } from '@finance/domain/value/settled-obligations';
import { DomainEvent } from '@framework/domain';

/**
 * The customer accounts in memory, for unit specs — the write side, the
 * reader, the obligation settlements and (area 7) the return decisions in one. A save refuses a lost update
 * as the Prisma one will (`CustomerAccountChanged`): the stored account must
 * be at exactly the version the saved one was loaded at.
 */
export class InMemoryCustomerAccountRepository
  extends CustomerAccountRepository
  implements CustomerAccountReader, ObligationSettlements, ReturnDecisionReader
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
    const decidedElsewhere = this.decisionsInForce().find(
      (held) =>
        held.detailCode !== account.detailCode() &&
        account
          .returnDecisionsSinceLoad()
          .some((made) => made.partReference === held.partReference),
    );
    if (decidedElsewhere !== undefined) {
      return Promise.reject(
        new ReturnAlreadyDecided(decidedElsewhere.partReference),
      );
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

  activeOn(sources: readonly ObligationSource[]): Promise<ActiveSettlement[]> {
    return Promise.resolve(
      [...this.records.values()]
        .flatMap((state) =>
          activeSettlementsOf(CustomerAccount.fromPersistence(state)),
        )
        .filter((settlement) =>
          sources.some((source) => sameSource(source, settlement.source)),
        ),
    );
  }

  inForce(): Promise<ReturnDecisionRow[]> {
    return Promise.resolve(this.decisionsInForce());
  }

  byIds(ids: readonly string[]): Promise<ReturnDecisionRow[]> {
    return Promise.resolve(
      this.allDecisions().filter(({ id }) => ids.includes(id)),
    );
  }

  invoicesDecided(
    proformaReference: string | null,
    references: readonly string[],
  ): Promise<ReadonlySet<string>> {
    return Promise.resolve(
      new Set(
        this.decisionsInForce()
          .filter(
            (decision) => decision.proformaReference === proformaReference,
          )
          .map((decision) => decision.invoiceReference)
          .filter((reference) => references.includes(reference)),
      ),
    );
  }

  private decisionsInForce(): ReturnDecisionRow[] {
    return this.allDecisions().filter((decision) => decision.inForce);
  }

  private allDecisions(): ReturnDecisionRow[] {
    return [...this.records.values()].flatMap((state) =>
      CustomerAccount.fromPersistence(state).returnDecisions(),
    );
  }

  private keep(account: CustomerAccount): void {
    this.records.set(account.detailCode(), {
      detailCode: account.detailCode(),
      openingCredit: account.openingCredit(),
      version: account.version(),
      settlements: account.settlements().map((view) => storedSettlement(view)),
      setAsides: account.setAsides().map((view) => storedSetAside(view)),
      chequeWaits: [...account.chequeWaits()],
      returnDecisions: [...account.returnDecisions()],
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
    returnDecisionId: view.returnDecisionId,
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
