import {
  InvoiceAgreementReader,
  InvoiceAgreementRow,
} from '@finance/application/service/invoice-agreement.reader';
import { InvoiceAgreementChanged } from '@finance/domain/exceptions/invoice-agreement-changed.exception';
import {
  InvoiceAgreement,
  StoredInvoiceAgreement,
} from '@finance/domain/invoice-agreement.aggregate';
import { InvoiceAgreementRepository } from '@finance/domain/service/invoice-agreement.repository';
import { Obligation } from '@finance/domain/value/obligation';
import { DomainEvent } from '@framework/domain';

/**
 * The invoices' agreements in memory, for unit specs — the write side and
 * the reader in one. A save refuses a lost update as the Prisma one does
 * (`InvoiceAgreementChanged`).
 */
export class InMemoryInvoiceAgreementRepository
  extends InvoiceAgreementRepository
  implements InvoiceAgreementReader
{
  private readonly records = new Map<string, StoredInvoiceAgreement>();
  public readonly dispatched: DomainEvent[] = [];
  public saves = 0;
  private concurrentCommit: (() => InvoiceAgreement) | null = null;

  /** Before the next save, another write commits the agreement `commit` makes — one that won the race. */
  commitsBeforeNextSave(commit: () => InvoiceAgreement): void {
    this.concurrentCommit = commit;
  }

  /** Stores `agreement` as it stands, as if saved earlier (events left as they are). */
  holds(agreement: InvoiceAgreement): this {
    this.keep(agreement);
    return this;
  }

  find(reference: string): Promise<InvoiceAgreement | null> {
    const stored = this.records.get(reference);
    return Promise.resolve(
      stored ? InvoiceAgreement.fromPersistence(copied(stored)) : null,
    );
  }

  save(agreement: InvoiceAgreement): Promise<void> {
    const concurrent = this.concurrentCommit;
    this.concurrentCommit = null;
    if (concurrent !== null) this.keep(concurrent());
    const stored = this.records.get(agreement.reference())?.history.length ?? 0;
    if (stored !== agreement.loadedVersion()) {
      return Promise.reject(new InvoiceAgreementChanged(agreement.reference()));
    }
    this.keep(agreement);
    this.saves += 1;
    this.dispatched.push(...agreement.releaseEvents());
    return Promise.resolve();
  }

  withTerms(): Promise<InvoiceAgreementRow[]> {
    return Promise.resolve(this.rows().filter((row) => row.terms !== null));
  }

  of(references: readonly string[]): Promise<InvoiceAgreementRow[]> {
    return Promise.resolve(
      this.rows().filter((row) => references.includes(row.reference)),
    );
  }

  private rows(): InvoiceAgreementRow[] {
    return [...this.records.values()].map((stored) => ({
      reference: stored.reference,
      version: stored.history.length,
      terms: stored.terms,
      obligations: copied(stored).obligations,
    }));
  }

  private keep(agreement: InvoiceAgreement): void {
    this.records.set(
      agreement.reference(),
      copied({
        reference: agreement.reference(),
        terms: agreement.terms(),
        obligations: agreement.obligations(),
        history: agreement.history(),
      }),
    );
  }
}

/** With obligations of its own: a loaded record's writes change them in place, and must not reach the store before it is saved. */
function copied(stored: StoredInvoiceAgreement): StoredInvoiceAgreement {
  return {
    ...stored,
    obligations: stored.obligations.map((obligation) =>
      Obligation.fromPersistence({
        id: obligation.id.asString(),
        termPosition: obligation.termPosition,
        termTitle: obligation.termTitle,
        kind: obligation.kind,
        amount: obligation.amount,
        dueDate: obligation.dueDate,
        methods: obligation.methods,
        state: obligation.state,
        outReason: obligation.outReason,
        outAt: obligation.outAt,
        outVersion: obligation.outVersion,
      }),
    ),
  };
}
