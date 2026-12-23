import { Entity, Identity } from '@framework/domain';

import { ObligationSource } from './account-amounts';
import { AccountActor, SettlementUndo } from './account-settlement';
import { CalendarDate } from './calendar-date.vo';
import { ChequeBounce } from './cheque-standing';
import { FinanceStartDate } from './finance-start-date.vo';
import { ReturnPart } from './return-part';
import { SettledObligations } from './settled-obligations';

/** A reduction as the user picks it: how much of an obligation the return settles, in Rial. */
export interface ReturnReduction {
  readonly obligationId: string;
  readonly amount: bigint;
}

/** What goes back to forecast on the pro-forma, and when it is expected (design T5). */
export interface ReturnForecast {
  /** In Rial: from 1 to the return's amount. */
  readonly amount: bigint;
  readonly date: CalendarDate;
}

/** A decision on a return part as the user asks for it (the contract's body). */
export interface ReturnDecisionRequest {
  readonly partReference: string;
  /** The part's amount the user saw. */
  readonly expectedAmount: bigint;
  readonly rows: readonly ReturnReduction[];
  readonly forecast:
    | (ReturnForecast & {
        /** The pro-forma's version the user saw. */
        readonly expectedProformaVersion: number;
      })
    | null;
}

/** What the returned invoice owes, and through which document: its pro-forma, or its own terms. */
export interface ReturnDocument {
  readonly source: ObligationSource;
  /** `null` when the sales data does not hold it. */
  readonly documentNumber: string | null;
  /** The document's customer in the sales data now; `null` when it has no detail code. */
  readonly customerDetailCode: string | null;
  /** The invoice's active obligations on the document, all firm — not the document's others. */
  readonly obligations: readonly {
    readonly obligationId: string;
    /** Its title as read (the contract's "Obligation title"). */
    readonly title: string;
    /** In Rial. */
    readonly amount: bigint;
  }[];
  /** Every active settlement on the document's obligations, from whichever account, read under the lock. */
  readonly settled: SettledObligations;
  /** The bounce in force of a receipt the sales data holds now. */
  readonly bounceOf: (receiptReference: string) => ChequeBounce | null;
}

/** What a decision is checked against, read when it is made. */
export interface ReturnDecisionFacts {
  /** The part as the sales data has it now, whatever its date or customer; `null` when it holds none. */
  readonly part: ReturnPart | null;
  readonly start: FinanceStartDate;
  /**
   * `null` while the invoice cannot take a return: not converted on its
   * pro-forma (approved or closed) or, with no pro-forma, without terms.
   */
  readonly document: ReturnDocument | null;
  /** The part's pro-forma record; `null` for a part with no pro-forma. */
  readonly proforma: {
    readonly approved: boolean;
    readonly version: number;
  } | null;
}

/** What an undo of a decision is checked against. */
export interface ReturnDecisionUndoFacts {
  /** The part as the sales data has it now, to name it; `null` when it no longer holds it. */
  readonly part: ReturnPart | null;
  /** The pro-forma's record and the version the user saw (`null`: none sent); needed when the decision made a forecast. */
  readonly proforma: {
    readonly expectedVersion: number | null;
    readonly version: number;
  } | null;
  /** An active conversion shrank the forecast the decision made (`ProformaStatus.returnedForecastConverted`). */
  readonly forecastConverted: boolean;
}

/** What a decision records when it is made. */
export interface ReturnDecisionFields {
  readonly partReference: string;
  readonly invoiceReference: string;
  /** `null` for an invoice settled through its own terms. */
  readonly proformaReference: string | null;
  /** In Rial: the part's amount then, always `reduction` + `credit`. */
  readonly amount: bigint;
  readonly reduction: bigint;
  readonly credit: bigint;
  readonly forecast: ReturnForecast | null;
  readonly by: AccountActor;
  readonly at: Date;
  /** The account's version the write making it produced. */
  readonly version: number;
}

export interface StoredReturnDecision extends ReturnDecisionFields {
  readonly id: string;
  readonly undo: SettlementUndo | null;
}

/** A decision as everything outside its account reads it: a frozen copy. */
export interface ReturnDecisionView extends StoredReturnDecision {
  /** The account that made it: its customer's detail code. */
  readonly detailCode: string;
  /** Not undone. */
  readonly inForce: boolean;
}

/**
 * What somebody decided a return part does (area 7, design §5.3) — a local
 * entity of the customer's account, which holds the settlements it made.
 * Never deleted: an undo marks it undone and keeps it, and the part may then
 * be decided again by a new one. Refuses a shape no write makes (a plain
 * `Error`, a 500).
 */
export class ReturnDecision extends Entity {
  private constructor(
    id: Identity,
    readonly fields: ReturnDecisionFields,
    private undone: SettlementUndo | null,
  ) {
    super(id);
    assertShape(id.asString(), fields);
  }

  /** A new decision, in force, with an identity of its own. */
  static made(fields: ReturnDecisionFields): ReturnDecision {
    return new ReturnDecision(Identity.new(), fields, null);
  }

  static fromPersistence(stored: StoredReturnDecision): ReturnDecision {
    return new ReturnDecision(
      Identity.fromString(stored.id),
      fieldsOf(stored),
      stored.undo,
    );
  }

  get undo(): SettlementUndo | null {
    return this.undone;
  }

  /** Not undone. */
  get inForce(): boolean {
    return this.undone === null;
  }

  /** A frozen copy, for reading outside the account of `detailCode`. */
  view(detailCode: string): ReturnDecisionView {
    return Object.freeze({
      ...this.fields,
      id: this.id.asString(),
      detailCode,
      undo: this.undone,
      inForce: this.inForce,
    });
  }

  /** Undone for good. */
  markUndone(undo: SettlementUndo): void {
    if (!this.inForce) {
      throw new Error(
        `Return decision ${this.id.asString()} is already undone`,
      );
    }
    this.undone = undo;
  }
}

function fieldsOf(stored: StoredReturnDecision): ReturnDecisionFields {
  return {
    partReference: stored.partReference,
    invoiceReference: stored.invoiceReference,
    proformaReference: stored.proformaReference,
    amount: stored.amount,
    reduction: stored.reduction,
    credit: stored.credit,
    forecast: stored.forecast,
    by: stored.by,
    at: stored.at,
    version: stored.version,
  };
}

function assertShape(id: string, fields: ReturnDecisionFields): void {
  const { amount, reduction, credit, forecast } = fields;
  if (
    amount <= 0n ||
    reduction < 0n ||
    credit < 0n ||
    reduction + credit !== amount
  ) {
    throw new Error(
      `Return decision ${id} splits ${amount} Rials into ${reduction} and ${credit}`,
    );
  }
  if (
    forecast !== null &&
    (fields.proformaReference === null ||
      forecast.amount <= 0n ||
      forecast.amount > amount)
  ) {
    throw new Error(
      `Return decision ${id} puts ${forecast.amount} Rials back into forecast on ${fields.proformaReference ?? 'no pro-forma'}`,
    );
  }
}
