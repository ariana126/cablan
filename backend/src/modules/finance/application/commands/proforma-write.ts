import { ProformaNotFound } from '@finance/application/exceptions';
import {
  ProformaMoveContext,
  ProformaStatus,
} from '@finance/domain/proforma-status.aggregate';
import { FinanceStartDates } from '@finance/domain/service/finance-start-dates.port';
import { ProformaStatusRepository } from '@finance/domain/service/proforma-status.repository';
import { SalesDocuments } from '@finance/domain/service/sales-documents.port';
import { Clock, DisplayNameProvider, Identity } from '@framework/domain';

/** What a write on a pro-forma's record reads first. */
export interface ProformaWriteSources {
  readonly salesDocuments: SalesDocuments;
  readonly startDates: FinanceStartDates;
  readonly statuses: ProformaStatusRepository;
  readonly displayNames: DisplayNameProvider;
  readonly clock: Clock;
}

/** A pro-forma's record, and what a write on it happens against. */
export interface ProformaWrite {
  readonly record: ProformaStatus;
  readonly context: ProformaMoveContext;
}

/**
 * What every write on a pro-forma's record starts with: the pro-forma in
 * the sales data now (series 20, from the start date on) — else
 * `ProformaNotFound`, before anything else; its record, or an untouched one,
 * **by the key the source answered with** (a source may find one pro-forma
 * under several spellings of its key, and each would otherwise get a record
 * of its own); the actor's name as it stands; the clock's now.
 */
export async function loadProformaForWrite(
  sources: ProformaWriteSources,
  reference: string,
  actorId: Identity,
): Promise<ProformaWrite> {
  const start = sources.startDates.current();
  const proforma = await sources.salesDocuments.proformaByReference(
    reference,
    start,
  );
  if (proforma === null || !start.includes(proforma.date)) {
    throw new ProformaNotFound(reference);
  }
  const record =
    (await sources.statuses.find(proforma.reference)) ??
    ProformaStatus.untouched(proforma.reference);
  return {
    record,
    context: {
      proforma,
      by: {
        userId: actorId.asString(),
        name: await sources.displayNames.getName(actorId),
      },
      at: sources.clock.now(),
    },
  };
}
