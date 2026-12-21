import { ProformaNotFound } from '@finance/application/exceptions';
import { exclusivelyForCustomers } from '@finance/application/service/customer-lock';
import { ObligationSettled } from '@finance/domain/exceptions/obligation-settled.exception';
import {
  ProformaStatus,
  ProformaWriteContext,
} from '@finance/domain/proforma-status.aggregate';
import { FinanceStartDates } from '@finance/domain/service/finance-start-dates.port';
import { ObligationSettlements } from '@finance/domain/service/obligation-settlements.port';
import { ProformaStatusRepository } from '@finance/domain/service/proforma-status.repository';
import { SalesDocuments } from '@finance/domain/service/sales-documents.port';
import { SettledObligations } from '@finance/domain/value/settled-obligations';
import { UnitOfWork } from '@framework/application';
import { Clock, DisplayNameProvider, Identity } from '@framework/domain';

/** What a write on a pro-forma's record reads first. */
export interface ProformaWriteSources {
  readonly salesDocuments: SalesDocuments;
  readonly startDates: FinanceStartDates;
  readonly statuses: ProformaStatusRepository;
  readonly settlements: ObligationSettlements;
  readonly displayNames: DisplayNameProvider;
  readonly clock: Clock;
  readonly unitOfWork: UnitOfWork;
}

/** A pro-forma's record, and what a write on it happens against. */
export interface ProformaWrite {
  readonly record: ProformaStatus;
  readonly context: ProformaWriteContext;
}

/**
 * Whether a write takes the lock of the pro-forma's customer (area 4, design
 * §5.8): every write that takes obligations out — a step back, a void, a
 * terms save, a conversion's undo — so a settlement racing it sees its
 * result, or it sees the settlement's.
 */
export type ProformaWriteLock = 'customer' | 'none';

/**
 * Runs a write on a pro-forma's record. First the pro-forma in the sales
 * data now (series 20, from the start date on) — else `ProformaNotFound`,
 * before anything else; then, holding its customer's lock when `lock` asks
 * for it (none for a pro-forma with no detail code), its record or an
 * untouched one — **by the key the source answered with** (a source may find
 * one pro-forma under several spellings of its key, and each would
 * otherwise get a record of its own) — what the customer accounts settled of
 * its obligations, the actor's name as it stands and the clock's now; then
 * `work`, which saves. An `ObligationSettled` refusal leaves titled with the
 * invoices' numbers the sales data links now (one more read, refused writes
 * only).
 */
export async function writeOnProforma<T>(
  sources: ProformaWriteSources,
  reference: string,
  actorId: Identity,
  lock: ProformaWriteLock,
  work: (write: ProformaWrite) => Promise<T>,
): Promise<T> {
  const start = sources.startDates.current();
  const proforma = await sources.salesDocuments.proformaByReference(
    reference,
    start,
  );
  if (proforma === null || !start.includes(proforma.date)) {
    throw new ProformaNotFound(reference);
  }
  const customers =
    lock === 'customer' ? [proforma.customer?.detailCode ?? null] : [];
  try {
    return await exclusivelyForCustomers(
      sources.unitOfWork,
      customers,
      async () => {
        const record =
          (await sources.statuses.find(proforma.reference)) ??
          ProformaStatus.untouched(proforma.reference);
        const active = await sources.settlements.activeOn([proforma.reference]);
        // Read under the lock only when one was taken: a write taking
        // obligations out refuses the other (`readUnderLock`).
        const settled =
          lock === 'customer'
            ? SettledObligations.underCustomerLock(active)
            : SettledObligations.of(active);
        return work({
          record,
          context: {
            proforma,
            by: {
              userId: actorId.asString(),
              name: await sources.displayNames.getName(actorId),
            },
            at: sources.clock.now(),
            settled,
          },
        });
      },
    );
  } catch (error) {
    if (!(error instanceof ObligationSettled)) throw error;
    const invoices = await sources.salesDocuments.invoicesOfProforma(
      proforma.reference,
      start,
    );
    throw error.namedWith(
      new Map(invoices.map((invoice) => [invoice.reference, invoice.number])),
    );
  }
}
