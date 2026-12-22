import { InvoiceAgreementChanged } from '@finance/domain/exceptions/invoice-agreement-changed.exception';
import { InvoiceAgreement } from '@finance/domain/invoice-agreement.aggregate';
import { InvoiceAgreementRepository } from '@finance/domain/service/invoice-agreement.repository';
import { DomainEventDispatcher } from '@framework/application';
import { PrismaService } from '@framework/infrastructure';
import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';

import {
  INVOICE_AGREEMENT_INCLUDE,
  invoiceEntryRow,
  invoiceObligationRow,
  invoiceTermRow,
  toAgreement,
} from './invoice-agreement.mapper';
import { obligationState } from './proforma-status.mapper';
import { isUniqueViolation } from './unique-violation';

/**
 * Invoices' agreements in `invoice_agreement`, their terms in `invoice_term`
 * (replaced whole on each save), their obligations in `invoice_obligation`
 * (each inserted once, then only taken out) and their history in
 * `invoice_agreement_entry`. A save is a conditional write on the version it
 * was loaded at, as `PrismaProformaStatusRepository`'s: of two racing writes
 * the later commit is refused as `InvoiceAgreementChanged`. The write and its
 * events' handlers (the audit entry) share one transaction (ADR 0007).
 * Everything on `txHost.tx`.
 */
@Injectable()
export class PrismaInvoiceAgreementRepository extends InvoiceAgreementRepository {
  constructor(
    private readonly txHost: TransactionHost<
      TransactionalAdapterPrisma<PrismaService>
    >,
    private readonly dispatcher: DomainEventDispatcher,
  ) {
    super();
  }

  async find(reference: string): Promise<InvoiceAgreement | null> {
    const row = await this.txHost.tx.invoiceAgreementRecord.findUnique({
      where: { reference },
      include: INVOICE_AGREEMENT_INCLUDE,
    });
    return row ? toAgreement(row) : null;
  }

  async save(agreement: InvoiceAgreement): Promise<void> {
    const entries = agreement.entriesSinceLoad();
    if (entries.length === 0) return;
    const reference = agreement.reference();
    await this.txHost.withTransaction(async () => {
      try {
        await this.writeRecord(agreement);
        await this.txHost.tx.invoiceAgreementEntry.createMany({
          data: entries.map((entry, index) =>
            invoiceEntryRow(
              reference,
              entry,
              agreement.loadedVersion() + index,
            ),
          ),
        });
        await this.writeTerms(agreement);
        await this.writeObligations(agreement);
      } catch (error) {
        if (isUniqueViolation(error)) {
          throw new InvoiceAgreementChanged(reference);
        }
        throw error;
      }
      await this.dispatcher.dispatch(agreement.releaseEvents());
    });
  }

  private async writeRecord(agreement: InvoiceAgreement): Promise<void> {
    const reference = agreement.reference();
    const version = agreement.version();
    if (agreement.loadedVersion() === 0) {
      await this.txHost.tx.invoiceAgreementRecord.create({
        data: { reference, version },
      });
      return;
    }
    const { count } = await this.txHost.tx.invoiceAgreementRecord.updateMany({
      where: { reference, version: agreement.loadedVersion() },
      data: { version },
    });
    if (count === 0) throw new InvoiceAgreementChanged(reference);
  }

  private async writeTerms(agreement: InvoiceAgreement): Promise<void> {
    const reference = agreement.reference();
    await this.txHost.tx.invoiceTermRecord.deleteMany({ where: { reference } });
    await this.txHost.tx.invoiceTermRecord.createMany({
      data: (agreement.terms()?.list() ?? []).map((term, position) =>
        invoiceTermRow(reference, term, position),
      ),
    });
  }

  /** Those taken out are updated only from active, so a row never comes back; the new ones follow those stored. */
  private async writeObligations(agreement: InvoiceAgreement): Promise<void> {
    const reference = agreement.reference();
    for (const obligation of agreement.obligationsTakenOutSinceLoad()) {
      const { count } = await this.txHost.tx.invoiceObligation.updateMany({
        where: { id: obligation.id.asString(), reference, state: 'active' },
        data: obligationState(obligation),
      });
      if (count === 0) {
        throw new Error(
          `Obligation ${obligation.id.asString()} of invoice ${reference} was not active in the store`,
        );
      }
    }
    const made = agreement.obligationsSinceLoad();
    const stored = agreement.obligations().length - made.length;
    await this.txHost.tx.invoiceObligation.createMany({
      data: made.map((obligation, index) =>
        invoiceObligationRow(reference, obligation, stored + index),
      ),
    });
  }
}
