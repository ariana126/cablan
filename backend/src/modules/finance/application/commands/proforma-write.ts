import { ProformaNotFound } from '@finance/application/exceptions';
import {
  customerLockKeys,
  exclusively,
  invoiceLockKey,
} from '@finance/application/service/customer-lock';
import { ObligationSettled } from '@finance/domain/exceptions/obligation-settled.exception';
import {
  ProformaStatus,
  ProformaWriteContext,
} from '@finance/domain/proforma-status.aggregate';
import { FinanceStartDates } from '@finance/domain/service/finance-start-dates.port';
import { ObligationSettlements } from '@finance/domain/service/obligation-settlements.port';
import { ProformaStatusRepository } from '@finance/domain/service/proforma-status.repository';
import { SalesDocuments } from '@finance/domain/service/sales-documents.port';
import { LinkedInvoice } from '@finance/domain/value/linked-invoice';
import { ProformaSummary } from '@finance/domain/value/proforma-summary';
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
  /** The invoice `ProformaWriteLock` names, as the sales data links it to the pro-forma now; `null` when it does not, or none is named. */
  readonly invoice: LinkedInvoice | null;
}

/**
 * The lock a write takes. The pro-forma's customer's (area 4, design §5.8):
 * every write that takes obligations out — a step back, a void, a terms
 * save, a conversion's undo — so a settlement racing it sees its result, or
 * it sees the settlement's. An invoice's (area 3b, design §5.4): its
 * conversion, so it and a save of the invoice's own terms, or a conversion
 * of it on another pro-forma, never both pass.
 */
export type ProformaWriteLock =
  | 'customer'
  | { readonly invoice: string }
  | 'none';

/**
 * Runs a write on a pro-forma's record. First the pro-forma in the sales
 * data now (series 20, from the start date on) — else `ProformaNotFound`,
 * before anything else, and the invoice when `lock` names one; then, holding
 * the lock `lock` asks for (none for a pro-forma with no detail code), its
 * record or an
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
  const proforma = await findProforma(sources, reference);
  const invoice =
    typeof lock === 'string'
      ? null
      : await linkedInvoice(sources, proforma.reference, lock.invoice);
  try {
    return await exclusively(
      sources.unitOfWork,
      lockKeysOf(lock, proforma),
      async () => {
        const { record, context } = await recordForWrite(
          sources,
          proforma,
          actorId,
          lock === 'customer' ? 'locked' : 'unlocked',
        );
        return work({ record, invoice, context });
      },
    );
  } catch (error) {
    if (!(error instanceof ObligationSettled)) throw error;
    const invoices = await sources.salesDocuments.invoicesOfProforma(
      proforma.reference,
      sources.startDates.current(),
    );
    throw error.namedWith(
      new Map(invoices.map((invoice) => [invoice.reference, invoice.number])),
    );
  }
}

/** The pro-forma in the sales data now (series 20, from the start date on), else `ProformaNotFound`. */
export async function findProforma(
  sources: Pick<ProformaWriteSources, 'salesDocuments' | 'startDates'>,
  reference: string,
): Promise<ProformaSummary> {
  const start = sources.startDates.current();
  const proforma = await sources.salesDocuments.proformaByReference(
    reference,
    start,
  );
  if (proforma === null || !start.includes(proforma.date)) {
    throw new ProformaNotFound(reference);
  }
  return proforma;
}

/**
 * The record of `proforma`, or an untouched one, and what a write on it
 * happens against — read inside the write's transaction. What is settled
 * counts as read under the lock only when its customer's is held
 * (`locked`): a write taking obligations out refuses the other
 * (`readUnderLock`).
 */
export async function recordForWrite(
  sources: ProformaWriteSources,
  proforma: ProformaSummary,
  actorId: Identity,
  customer: 'locked' | 'unlocked',
): Promise<Pick<ProformaWrite, 'record' | 'context'>> {
  const record =
    (await sources.statuses.find(proforma.reference)) ??
    ProformaStatus.untouched(proforma.reference);
  const active = await sources.settlements.activeOn([
    { document: 'proforma', reference: proforma.reference },
  ]);
  return {
    record,
    context: {
      proforma,
      by: {
        userId: actorId.asString(),
        name: await sources.displayNames.getName(actorId),
      },
      at: sources.clock.now(),
      settled:
        customer === 'locked'
          ? SettledObligations.underLock(active)
          : SettledObligations.of(active),
      // An undo of a conversion reads them itself (area 7).
      invoicesWithDecidedReturns: null,
    },
  };
}

function lockKeysOf(
  lock: ProformaWriteLock,
  proforma: ProformaSummary,
): string[] {
  if (lock === 'none') return [];
  return lock === 'customer'
    ? customerLockKeys([proforma.customer?.detailCode ?? null])
    : [invoiceLockKey(lock.invoice)];
}

/** The invoice among those the sales data links to the pro-forma now. */
async function linkedInvoice(
  sources: ProformaWriteSources,
  proformaReference: string,
  invoiceReference: string,
): Promise<LinkedInvoice | null> {
  const invoices = await sources.salesDocuments.invoicesOfProforma(
    proformaReference,
    sources.startDates.current(),
  );
  return (
    invoices.find((invoice) => invoice.reference === invoiceReference) ?? null
  );
}
