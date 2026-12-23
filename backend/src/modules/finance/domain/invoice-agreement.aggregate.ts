import { AggregateRoot, Identity } from '@framework/domain';

import { InvoiceTermsChanged } from './events/invoice-terms-changed.event';
import { InvoiceTermsRegistered } from './events/invoice-terms-registered.event';
import { InvoiceTermsRemoved } from './events/invoice-terms-removed.event';
import { SettlementTermSnapshot } from './events/settlement-snapshots';
import { InvoiceAgreementChanged } from './exceptions/invoice-agreement-changed.exception';
import { InvoiceHasOwnTerms } from './exceptions/invoice-has-own-terms.exception';
import { InvoiceReturnDecided } from './exceptions/invoice-return-decided.exception';
import { InvoiceStillConverted } from './exceptions/invoice-still-converted.exception';
import { InvoiceTermsMissing } from './exceptions/invoice-terms-missing.exception';
import { ObligationSettled } from './exceptions/obligation-settled.exception';
import { SalesInvoiceAmountChanged } from './exceptions/sales-invoice-amount-changed.exception';
import { SalesInvoiceNotFound } from './exceptions/sales-invoice-not-found.exception';
import { InvoiceTerms } from './value/invoice-terms';
import { LinkedInvoice } from './value/linked-invoice';
import { Obligation } from './value/obligation';
import { optionalReason, requiredReason } from './value/reason';
import { SettledObligations } from './value/settled-obligations';
import { amountAsEntered } from './value/term-amounts';
import { UnlinkedInvoice } from './value/unlinked-invoice';

/** What a write on an invoice's agreement did. */
export const INVOICE_ACTIONS = [
  'register-terms',
  'change-terms',
  'remove-terms',
] as const;
export type InvoiceAction = (typeof INVOICE_ACTIONS)[number];

/** One entry of an invoice's history — never edited, never deleted. */
export interface InvoiceEntry {
  readonly action: InvoiceAction;
  readonly by: { readonly userId: string; readonly name: string };
  readonly at: Date;
  readonly reason: string | null;
}

/** What a write happens against. */
export interface InvoiceWriteContext {
  /** The invoice as the sales data holds it now; `null` when it holds none from the start date on. */
  readonly invoice: UnlinkedInvoice | null;
  readonly by: { readonly userId: string; readonly name: string };
  /** The framework clock's now. */
  readonly at: Date;
  /** What the accounts settled of its obligations, read under the invoice's lock. */
  readonly settled: SettledObligations;
  /** A return of the invoice's own part, behind no pro-forma, is decided (area 7, design §5.6), read under the same lock: its terms stand until that is undone. */
  readonly returnDecided: boolean;
}

/** An agreement as the store holds it. */
export interface StoredInvoiceAgreement {
  readonly reference: string;
  /** `null` when none are in force. */
  readonly terms: InvoiceTerms | null;
  /** In the order they were made. */
  readonly obligations: readonly Obligation[];
  /** Oldest first. */
  readonly history: readonly InvoiceEntry[];
}

/**
 * What was agreed for the part of a sales invoice no pro-forma stands behind
 * (area 3b, design §5), keyed by the sales data's reference — it holds
 * nothing else of the invoice (D4): its terms, the firm obligations derived
 * from them, and its history. An invoice nobody has entered terms for has no
 * record (`untouched`).
 *
 * Each write checks in the order the HTTP contract pins, appends one history
 * entry — so the version is the history's length — and records one event; a
 * refused write changes nothing. Saving again and removing take every active
 * obligation out (`terms-changed`), never while one is settled (I6): each
 * decides on settlements read under the invoice's lock, which every payment
 * of it takes too.
 */
export class InvoiceAgreement extends AggregateRoot {
  private readonly obligationsSoFar: Obligation[];
  private readonly loadedObligations: number;
  private readonly entries: InvoiceEntry[];
  private readonly loadedEntries: number;

  private constructor(
    reference: string,
    private currentTerms: InvoiceTerms | null,
    obligations: readonly Obligation[],
    history: readonly InvoiceEntry[],
  ) {
    super(Identity.fromString(reference));
    this.obligationsSoFar = [...obligations];
    this.loadedObligations = obligations.length;
    this.entries = [...history];
    this.loadedEntries = history.length;
  }

  static untouched(reference: string): InvoiceAgreement {
    return new InvoiceAgreement(reference, null, [], []);
  }

  /** A stored record, refused loudly (a plain `Error`) when it breaks what every write leaves. */
  static fromPersistence(stored: StoredInvoiceAgreement): InvoiceAgreement {
    const record = new InvoiceAgreement(
      stored.reference,
      stored.terms,
      stored.obligations,
      stored.history,
    );
    record.assertObligationsConsistent();
    return record;
  }

  reference(): string {
    return this.id.asString();
  }

  /** Bumped by every write; 0 with no record. */
  version(): number {
    return this.entries.length;
  }

  /** `null` when none are in force. */
  terms(): InvoiceTerms | null {
    return this.currentTerms;
  }

  /** In the order they were made, active and out alike. */
  obligations(): readonly Obligation[] {
    return [...this.obligationsSoFar];
  }

  /** The active obligations' total, in Rial; 0 when none. */
  activeTotal(): bigint {
    return this.activeObligations().reduce(
      (total, obligation) => total + obligation.amount,
      0n,
    );
  }

  /** Oldest first. */
  history(): readonly InvoiceEntry[] {
    return [...this.entries];
  }

  /** The version it was loaded at — 0 for an untouched one. */
  loadedVersion(): number {
    return this.loadedEntries;
  }

  /** The entries made since the record was loaded — what a save appends. */
  entriesSinceLoad(): readonly InvoiceEntry[] {
    return this.entries.slice(this.loadedEntries);
  }

  /** The obligations derived since the record was loaded — what a save inserts. */
  obligationsSinceLoad(): readonly Obligation[] {
    return this.obligationsSoFar.slice(this.loadedObligations);
  }

  /** The loaded obligations a write since then took out — what a save updates. */
  obligationsTakenOutSinceLoad(): readonly Obligation[] {
    return this.obligationsSoFar
      .slice(0, this.loadedObligations)
      .filter(
        (obligation) =>
          obligation.outVersion !== null &&
          obligation.outVersion > this.loadedEntries,
      );
  }

  /**
   * Saves the terms (design §5.3) for the version and the unlinked amount
   * the user saw. `convertedElsewhere` is what the invoice's active
   * conversions, on any pro-forma, already owe of it (§5.4). A reason is
   * asked only while terms are in force.
   */
  saveTerms(
    expected: { readonly version: number; readonly amount: bigint },
    terms: InvoiceTerms,
    reason: string | null,
    convertedElsewhere: bigint,
    context: InvoiceWriteContext,
  ): void {
    const { invoice } = context;
    if (invoice === null || invoice.amount <= 0n) {
      throw new SalesInvoiceNotFound(this.reference());
    }
    this.assertVersion(expected.version);
    if (expected.amount !== invoice.amount) {
      throw new SalesInvoiceAmountChanged(this.reference());
    }
    this.assertNoneSettled(context.settled);
    this.assertNoReturnDecided(context);
    if (convertedElsewhere + invoice.amount > invoice.totalAmount) {
      throw new InvoiceStillConverted(this.reference());
    }
    const before = this.currentTerms;
    const given =
      before === null
        ? optionalReason(reason)
        : requiredReason(reason, this.reference());
    terms.assertAcceptable(invoice);
    this.takeObligationsOut(context.at);
    for (const [termPosition, term] of terms.resolve(invoice).entries()) {
      this.obligationsSoFar.push(
        Obligation.derived({
          termPosition,
          termTitle: term.title,
          kind: 'firm',
          amount: term.amount,
          dueDate: term.dueDate,
          methods: term.methods,
        }),
      );
    }
    this.currentTerms = terms;
    this.record(
      before === null ? 'register-terms' : 'change-terms',
      given,
      context,
    );
    const Event =
      before === null ? InvoiceTermsRegistered : InvoiceTermsChanged;
    this.recordThat(
      new Event(
        this.reference(),
        invoice.number,
        invoice.customer?.name ?? null,
        given,
        before === null ? null : termSnapshots(before),
        termSnapshots(terms),
      ),
    );
    this.assertObligationsConsistent();
  }

  /**
   * Refuses converting `invoice` on a pro-forma (design §5.4) while terms are
   * in force and, with what is already converted of it on any pro-forma,
   * they and this conversion would owe more than the invoice.
   */
  assertConvertible(invoice: LinkedInvoice, convertedElsewhere: bigint): void {
    if (this.currentTerms === null) return;
    const owed =
      this.activeTotal() + convertedElsewhere + invoice.amountForProforma;
    if (owed > invoice.totalAmount) {
      throw new InvoiceHasOwnTerms(this.reference());
    }
  }

  /** Removes the terms, with a reason — also of an invoice the sales data no longer holds (design §5.3). */
  removeTerms(
    expectedVersion: number,
    reason: string | null,
    context: InvoiceWriteContext,
  ): void {
    if (this.version() === 0) throw new SalesInvoiceNotFound(this.reference());
    this.assertVersion(expectedVersion);
    if (this.currentTerms === null) {
      throw new InvoiceTermsMissing(this.reference());
    }
    this.assertNoneSettled(context.settled);
    this.assertNoReturnDecided(context);
    const given = requiredReason(reason, this.reference());
    this.takeObligationsOut(context.at);
    this.currentTerms = null;
    this.record('remove-terms', given, context);
    this.recordThat(
      new InvoiceTermsRemoved(
        this.reference(),
        context.invoice?.number ?? null,
        context.invoice?.customer?.name ?? null,
        given,
      ),
    );
    this.assertObligationsConsistent();
  }

  private activeObligations(): Obligation[] {
    return this.obligationsSoFar.filter((obligation) => obligation.isActive());
  }

  private assertVersion(expected: number): void {
    if (expected !== this.version()) {
      throw new InvoiceAgreementChanged(this.reference());
    }
  }

  private assertNoneSettled(settled: SettledObligations): void {
    if (!settled.readUnderLock) {
      throw new Error(
        `The settlements of invoice ${this.reference()} were read without the lock`,
      );
    }
    const held = settled.settledAmong(this.activeObligations());
    if (held.length === 0) return;
    throw new ObligationSettled(
      this.reference(),
      held.map((obligation) => ({
        termTitle: obligation.termTitle,
        invoiceReference: null,
      })),
    );
  }

  private assertNoReturnDecided({ returnDecided }: InvoiceWriteContext): void {
    if (returnDecided) throw new InvoiceReturnDecided(this.reference());
  }

  private takeObligationsOut(at: Date): void {
    const outVersion = this.version() + 1;
    for (const obligation of this.activeObligations()) {
      obligation.takeOut('terms-changed', at, outVersion);
    }
  }

  private record(
    action: InvoiceAction,
    reason: string | null,
    context: InvoiceWriteContext,
  ): void {
    this.entries.push({ action, by: context.by, at: context.at, reason });
  }

  /** At most one active obligation per term, all firm, and none without terms. */
  private assertObligationsConsistent(): void {
    const active = this.activeObligations();
    if (active.length === 0) return;
    const record = `The agreement of invoice ${this.reference()}`;
    if (this.currentTerms === null) {
      throw new Error(`${record} has active obligations and no terms`);
    }
    const positions = new Set(active.map((each) => each.termPosition));
    if (positions.size < active.length) {
      throw new Error(`${record} has two active obligations for one term`);
    }
    if (active.some((obligation) => obligation.kind !== 'firm')) {
      throw new Error(`${record} has an active obligation that is not firm`);
    }
  }
}

/** The terms as an event carries them: a pro-forma's shape, without prepayment or delivery. */
function termSnapshots(terms: InvoiceTerms): SettlementTermSnapshot[] {
  const titles = terms.titles();
  return terms.list().map(({ amount, methods, due }, index) => ({
    title: titles[index],
    prepayment: false,
    amountKind: amount.kind,
    amount: amountAsEntered(amount),
    methods: [...methods],
    dueBasis: due.basis,
    dueDate: due.basis === 'date' ? due.date.asString() : null,
    dueDays: due.basis === 'date' ? null : due.days,
    deliveryNumber: null,
  }));
}
