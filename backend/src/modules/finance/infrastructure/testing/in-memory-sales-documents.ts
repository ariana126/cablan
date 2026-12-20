import { SalesDocuments } from '@finance/domain/service/sales-documents.port';
import { CalendarDate } from '@finance/domain/value/calendar-date.vo';
import { FinanceStartDate } from '@finance/domain/value/finance-start-date.vo';
import {
  ProformaCustomer,
  ProformaSummary,
} from '@finance/domain/value/proforma-summary';

/** A pro-forma as the sales source holds it — series included. */
export interface HeldProforma {
  readonly series: number;
  readonly number: string;
  readonly date: string;
  readonly validUntil: string | null;
  readonly customer: ProformaCustomer | null;
  readonly finalAmount: bigint;
}

const PROFORMA_SERIES = 20;

/**
 * The sales documents in memory, standing in for Nosa wherever finance must
 * not reach it: always on the test stack, where a test runner sets them
 * (`POST /testing/finance/proformas`), and on a dev stack that chooses it. It
 * answers as the port promises — series 20, from the start on.
 */
export class InMemorySalesDocuments implements SalesDocuments {
  private held: readonly HeldProforma[] = [];

  replaceWith(proformas: readonly HeldProforma[]): void {
    this.held = [...proformas];
  }

  clear(): void {
    this.held = [];
  }

  proformasSince(start: FinanceStartDate): Promise<ProformaSummary[]> {
    return Promise.resolve(
      this.held
        .map((held, index) => ({ held, reference: `in-memory-${index + 1}` }))
        .filter(({ held }) => held.series === PROFORMA_SERIES)
        .map(({ held, reference }) => ({
          reference,
          number: held.number,
          date: CalendarDate.fromString(held.date),
          validUntil:
            held.validUntil === null
              ? null
              : CalendarDate.fromString(held.validUntil),
          customer: held.customer,
          finalAmount: held.finalAmount,
        }))
        .filter((proforma) => start.includes(proforma.date)),
    );
  }

  async proformaByReference(
    reference: string,
    start: FinanceStartDate,
  ): Promise<ProformaSummary | null> {
    const since = await this.proformasSince(start);
    return since.find((proforma) => proforma.reference === reference) ?? null;
  }
}
