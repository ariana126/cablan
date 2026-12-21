import { DeliveryDateBeforeProforma } from '../exceptions/delivery-date-before-proforma.exception';
import { DeliveryInUse } from '../exceptions/delivery-in-use.exception';
import { CalendarDate } from './calendar-date.vo';

/**
 * What the schedule asks of the terms naming its deliveries — the shape of
 * `SettlementTerms`, named here so the two files do not import each other.
 */
export interface TermsNamingDeliveries {
  deliveryNumbers(): number[];
  titlesUsing(deliveryNumber: number): string[];
}

/** A note's longest, once trimmed. The DTO refuses longer as a 400 first. */
export const DELIVERY_NOTE_MAX_LENGTH = 200;

/**
 * One delivery of a pro-forma's schedule (design T3): its number — the
 * user's, unique in the schedule, never renumbered — its date, or `null`
 * while «نامشخص», and an optional note.
 */
export interface Delivery {
  readonly number: number;
  readonly date: CalendarDate | null;
  readonly note: string | null;
}

/**
 * A pro-forma's delivery schedule, by delivery number. Its factory trims each
 * note (blank = none) and refuses what the HTTP contract's validation
 * already refuses (a plain `Error`): a number not a positive whole number, a
 * number twice, a note over the cap.
 */
export class DeliverySchedule {
  private constructor(private readonly deliveries: readonly Delivery[]) {}

  static none(): DeliverySchedule {
    return new DeliverySchedule([]);
  }

  static of(deliveries: readonly Delivery[]): DeliverySchedule {
    const numbers = deliveries.map((delivery) => delivery.number);
    if (
      numbers.some((number) => !(Number.isInteger(number) && number > 0)) ||
      new Set(numbers).size !== numbers.length
    ) {
      throw new Error(
        `Each delivery number is a positive whole number, once: ${numbers.join(',')}`,
      );
    }
    return new DeliverySchedule(
      deliveries
        .map((delivery) => ({ ...delivery, note: trimmedNote(delivery.note) }))
        .toSorted((left, right) => left.number - right.number),
    );
  }

  /** By number. */
  list(): readonly Delivery[] {
    return [...this.deliveries];
  }

  isEmpty(): boolean {
    return this.deliveries.length === 0;
  }

  /** The delivery of this number; `null` when the schedule has none. */
  deliveryNumbered(number: number): Delivery | null {
    return (
      this.deliveries.find((delivery) => delivery.number === number) ?? null
    );
  }

  /**
   * Refuses, in the contract's order, a delivery dated before the pro-forma,
   * then a delivery the terms name left out of the schedule (the lowest such
   * number, with every term naming it).
   */
  assertAcceptable(
    proformaDate: CalendarDate,
    terms: TermsNamingDeliveries | null,
    reference: string,
  ): void {
    if (
      this.deliveries.some(
        (delivery) => delivery.date?.isBefore(proformaDate) ?? false,
      )
    ) {
      throw new DeliveryDateBeforeProforma(reference);
    }
    const missing = (terms?.deliveryNumbers() ?? [])
      .filter((number) => this.deliveryNumbered(number) === null)
      .toSorted((left, right) => left - right);
    if (missing.length > 0) {
      throw new DeliveryInUse(
        reference,
        missing[0],
        terms!.titlesUsing(missing[0]),
      );
    }
  }
}

function trimmedNote(note: string | null): string | null {
  const trimmed = note?.trim() ?? '';
  if (trimmed.length > DELIVERY_NOTE_MAX_LENGTH) {
    throw new Error(
      `A delivery's note is at most ${DELIVERY_NOTE_MAX_LENGTH} characters`,
    );
  }
  return trimmed === '' ? null : trimmed;
}
