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
  /** Nosa's payment method name (`_PaymentMethods.pm_Name`), `null` for none. */
  readonly paymentMethod: string | null;
  /** Nosa's description of it (`pr_Desc`), `null` for none. */
  readonly description: string | null;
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

  /** Without the payment method and description, as the port promises. */
  proformasSince(start: FinanceStartDate): Promise<ProformaSummary[]> {
    return Promise.resolve(
      this.since(start).map(({ proforma }) => ({
        ...proforma,
        paymentTerms: NO_PAYMENT_TERMS,
      })),
    );
  }

  proformaByReference(
    reference: string,
    start: FinanceStartDate,
  ): Promise<ProformaSummary | null> {
    const found = this.since(start).find(
      ({ proforma }) => proforma.reference === reference,
    );
    return Promise.resolve(found?.proforma ?? null);
  }

  /** The series-20 pro-formas from the start on, each in full. */
  private since(start: FinanceStartDate): { proforma: ProformaSummary }[] {
    return this.held
      .map((held, index) => ({ held, reference: `in-memory-${index + 1}` }))
      .filter(({ held }) => held.series === PROFORMA_SERIES)
      .map(({ held, reference }) => ({
        proforma: {
          reference,
          number: held.number,
          date: CalendarDate.fromString(held.date),
          validUntil:
            held.validUntil === null
              ? null
              : CalendarDate.fromString(held.validUntil),
          customer: held.customer,
          finalAmount: held.finalAmount,
          paymentTerms: {
            method: held.paymentMethod,
            description: held.description,
          },
        },
      }))
      .filter(({ proforma }) => start.includes(proforma.date));
  }
}

const NO_PAYMENT_TERMS = { method: null, description: null } as const;
