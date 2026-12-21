import { CalendarDate } from '@finance/domain/value/calendar-date.vo';
import { ObligationKind } from '@finance/domain/value/obligation';
import { PaymentMethod } from '@finance/domain/value/settlement-term';

/**
 * A pro-forma's obligation as the customer accounts read it (area 4): its
 * record's facts, the invoice a firm one came from (`null` for a term's
 * own), and its place in the pro-forma's reading order.
 */
export interface ProformaObligationRow {
  readonly proformaReference: string;
  readonly obligationId: string;
  readonly termTitle: string;
  readonly kind: ObligationKind;
  readonly active: boolean;
  /** In Rial. */
  readonly amount: bigint;
  readonly dueDate: CalendarDate;
  readonly methods: readonly PaymentMethod[];
  readonly invoiceReference: string | null;
  /** Its place in `obligationsInReadingOrder` of its pro-forma, from 0. */
  readonly position: number;
}

/**
 * The obligations of several pro-formas in one read (area 4's customer list
 * and page), active and out alike — never one read per pro-forma.
 */
export abstract class ProformaObligationReader {
  abstract obligationsOf(
    proformaReferences: readonly string[],
  ): Promise<ProformaObligationRow[]>;
}
