import { Entity, Identity } from '@framework/domain';

import { CalendarDate } from './calendar-date.vo';
import { ProformaActor } from './proforma-move';

/**
 * A forecast a conversion took out (its shrink, 0 when only its remainder's
 * date moved), the row that came back with the remainder, `null` when it
 * was shrunk to 0, and the date the delivery its term follows had then
 * (`null` for a term following none, or an undated delivery) — so an undo
 * can tell whether that delivery was re-dated since.
 */
export interface ConversionShrink {
  readonly forecastId: string;
  /** In Rial. */
  readonly shrink: bigint;
  readonly returnedId: string | null;
  readonly deliveryDate: CalendarDate | null;
}

/** Who undid a conversion, when, why, and by which write of the record. */
export interface ConversionUndo {
  readonly by: ProformaActor;
  readonly at: Date;
  readonly reason: string;
  /** The record's version the undo produced. */
  readonly version: number;
}

/** What a conversion records when it is made (design §5.4). */
export interface ConversionFields {
  readonly invoiceReference: string;
  /** I, in Rial: the invoice's amount for the pro-forma then. */
  readonly invoiceAmount: bigint;
  /** s, in Rial. */
  readonly prepaymentShare: bigint;
  /** In Rial: what became firm with no forecast to shrink. */
  readonly surplus: bigint;
  readonly shrinks: readonly ConversionShrink[];
  readonly reason: string | null;
  readonly by: ProformaActor;
  readonly at: Date;
}

export interface StoredConversion extends ConversionFields {
  readonly id: string;
  readonly undo: ConversionUndo | null;
}

/**
 * One invoice converted into firm obligations on a pro-forma (area 3, design
 * §5.4) — a local entity of the pro-forma's record. The firm obligations it
 * made carry its identity. Never deleted: an undo marks it undone and keeps
 * it, and the invoice may then be converted again by a new one.
 */
export class InvoiceConversion extends Entity implements ConversionFields {
  readonly invoiceReference: string;
  readonly invoiceAmount: bigint;
  readonly prepaymentShare: bigint;
  readonly surplus: bigint;
  readonly shrinks: readonly ConversionShrink[];
  readonly reason: string | null;
  readonly by: ProformaActor;
  readonly at: Date;
  private undone: ConversionUndo | null;

  private constructor(
    id: Identity,
    fields: ConversionFields,
    undo: ConversionUndo | null,
  ) {
    super(id);
    this.invoiceReference = fields.invoiceReference;
    this.invoiceAmount = fields.invoiceAmount;
    this.prepaymentShare = fields.prepaymentShare;
    this.surplus = fields.surplus;
    this.shrinks = fields.shrinks.map((shrink) => ({ ...shrink }));
    this.reason = fields.reason;
    this.by = fields.by;
    this.at = fields.at;
    this.undone = undo;
  }

  /** A new active conversion, with an identity of its own. */
  static made(id: Identity, fields: ConversionFields): InvoiceConversion {
    return new InvoiceConversion(id, fields, null);
  }

  static fromPersistence(stored: StoredConversion): InvoiceConversion {
    return new InvoiceConversion(
      Identity.fromString(stored.id),
      stored,
      stored.undo,
    );
  }

  get undo(): ConversionUndo | null {
    return this.undone;
  }

  isActive(): boolean {
    return this.undone === null;
  }

  /** Undone for good. */
  markUndone(undo: ConversionUndo): void {
    if (!this.isActive()) {
      throw new Error(
        `Conversion ${this.id.asString()} of invoice ${this.invoiceReference} is already undone`,
      );
    }
    this.undone = undo;
  }
}
