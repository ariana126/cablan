import {
  exclusively,
  invoiceLockKey,
} from '@finance/application/service/customer-lock';
import { InvoiceConversionReader } from '@finance/application/service/invoice-conversion.reader';
import { ReturnDecisionReader } from '@finance/application/service/return-decision.reader';
import {
  InvoiceAgreement,
  InvoiceWriteContext,
} from '@finance/domain/invoice-agreement.aggregate';
import { FinanceStartDates } from '@finance/domain/service/finance-start-dates.port';
import { InvoiceAgreementRepository } from '@finance/domain/service/invoice-agreement.repository';
import { ObligationSettlements } from '@finance/domain/service/obligation-settlements.port';
import { SalesDocuments } from '@finance/domain/service/sales-documents.port';
import { SettledObligations } from '@finance/domain/value/settled-obligations';
import { UnitOfWork } from '@framework/application';
import { Clock, DisplayNameProvider, Identity } from '@framework/domain';

/** What a write on an invoice's agreement reads first. */
export interface InvoiceWriteSources {
  readonly salesDocuments: SalesDocuments;
  readonly startDates: FinanceStartDates;
  readonly agreements: InvoiceAgreementRepository;
  readonly settlements: ObligationSettlements;
  readonly conversions: InvoiceConversionReader;
  readonly returnDecisions: ReturnDecisionReader;
  readonly displayNames: DisplayNameProvider;
  readonly clock: Clock;
  readonly unitOfWork: UnitOfWork;
}

/** An invoice's agreement, and what a write on it happens against. */
export interface InvoiceWrite {
  readonly agreement: InvoiceAgreement;
  /** What the active conversions of the invoice, on any pro-forma, owe of it (design §5.4). */
  readonly convertedElsewhere: bigint;
  readonly context: InvoiceWriteContext;
}

/**
 * Runs a write on the agreement of the invoice `reference` (area 3b, design
 * §5.3). First the invoice in the sales data now, `null` when it holds none
 * from the start date on — whether that refuses the write is the
 * agreement's. Then, holding the invoice's lock, which every payment and
 * conversion of it takes too: its agreement or an untouched one, what the
 * accounts settled of it, whether a return of its own part is decided
 * (area 7: a decision takes this lock too), what is converted of it, the actor's name as it
 * stands and the clock's now; `work`; and the save, which refuses a lost
 * race as `InvoiceAgreementChanged`.
 */
export async function writeOnInvoice(
  sources: InvoiceWriteSources,
  reference: string,
  actorId: Identity,
  work: (write: InvoiceWrite) => void,
): Promise<void> {
  const start = sources.startDates.current();
  const answered = await sources.salesDocuments.invoicesByReferences(
    [reference],
    start,
  );
  const invoice =
    answered.find(
      (each) => each.reference === reference && start.includes(each.date),
    ) ?? null;
  await exclusively(
    sources.unitOfWork,
    [invoiceLockKey(reference)],
    async () => {
      const agreement =
        (await sources.agreements.find(reference)) ??
        InvoiceAgreement.untouched(reference);
      const settlements = await sources.settlements.activeOn([
        { document: 'invoice', reference },
      ]);
      const decided = await sources.returnDecisions.invoicesDecided(null, [
        reference,
      ]);
      work({
        agreement,
        convertedElsewhere: await sources.conversions.activeAmountOf(reference),
        context: {
          invoice,
          by: {
            userId: actorId.asString(),
            name: await sources.displayNames.getName(actorId),
          },
          at: sources.clock.now(),
          settled: SettledObligations.underLock(settlements),
          returnDecided: decided.has(reference),
        },
      });
      await sources.agreements.save(agreement);
    },
  );
}
