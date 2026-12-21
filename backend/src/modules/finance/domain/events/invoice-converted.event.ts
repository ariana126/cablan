import { DomainEvent } from '@framework/domain';

/** A firm obligation a conversion made, as the event carries it: amount as decimal text, date ISO. */
export interface ConvertedFirmSnapshot {
  readonly title: string;
  readonly amount: string;
  readonly dueDate: string;
}

/** A forecast a conversion shrank or re-dated: its amount before and after, the remainder's date ISO. */
export interface ForecastShrinkSnapshot {
  readonly title: string;
  readonly from: string;
  readonly to: string;
  readonly remainderDueDate: string;
}

/**
 * An invoice was converted into firm obligations on a pro-forma (area 3,
 * design §5.4): the pro-forma's number and customer name and the invoice's
 * number and amounts as they stood (amounts as decimal Rial text), the firm
 * obligations made and the forecasts it changed, in term order, the reason
 * (`null` when none was given). `reference` is the sales data's key.
 */
export class InvoiceConverted implements DomainEvent {
  constructor(
    public readonly reference: string,
    public readonly number: string,
    public readonly customerName: string | null,
    public readonly invoiceReference: string,
    public readonly invoiceNumber: string,
    public readonly invoiceAmount: string,
    public readonly prepaymentShare: string,
    public readonly surplus: string,
    public readonly reason: string | null,
    public readonly firm: readonly ConvertedFirmSnapshot[],
    public readonly shrinks: readonly ForecastShrinkSnapshot[],
  ) {}
}
