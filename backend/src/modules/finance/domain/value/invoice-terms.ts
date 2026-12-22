import { InvoiceTermDueBeforeInvoice } from '../exceptions/invoice-term-due-before-invoice.exception';
import { InvoiceTermsTotalMismatch } from '../exceptions/invoice-terms-total-mismatch.exception';
import { SettlementAmountZero } from '../exceptions/settlement-amount-zero.exception';
import { SettlementRemainderZero } from '../exceptions/settlement-remainder-zero.exception';
import { SettlementTermsMultipleRemainders } from '../exceptions/settlement-terms-multiple-remainders.exception';
import { CalendarDate } from './calendar-date.vo';
import {
  assertDueDays,
  assertTermAmount,
  instalmentTitle,
  orderedMethods,
  PaymentMethod,
  TermAmount,
} from './settlement-term';
import {
  percentSum,
  sumWithoutRemainder,
  termAmountsAgainst,
} from './term-amounts';
import { UnlinkedInvoice } from './unlinked-invoice';

/** What an instalment of an invoice's due date follows (area 3b, design §5.2). */
export const INVOICE_DUE_BASES = ['date', 'after-invoice'] as const;
export type InvoiceDueBasis = (typeof INVOICE_DUE_BASES)[number];

/** When an instalment falls due: on a fixed date, or N calendar days after the invoice's date. */
export type InvoiceTermDue =
  | { readonly basis: 'date'; readonly date: CalendarDate }
  | { readonly basis: 'after-invoice'; readonly days: number };

/** One instalment of an invoice's terms: the goods have shipped, so there is no prepayment and no delivery. */
export interface InvoiceTerm {
  readonly amount: TermAmount;
  /** One or more, in `PAYMENT_METHODS` order. */
  readonly methods: readonly PaymentMethod[];
  readonly due: InvoiceTermDue;
}

/** An instalment against the invoice now. */
export interface ResolvedInvoiceTerm {
  readonly title: string;
  /** In Rial; may come out ≤ 0 once the invoice's amount fell. */
  readonly amount: bigint;
  readonly dueDate: CalendarDate;
  readonly methods: readonly PaymentMethod[];
}

/**
 * The settlement terms of the part of a sales invoice no pro-forma stands
 * behind (area 3b, design §5.2): one or more instalments in the user's
 * order, titled «قسط 1», «قسط 2», …. What they come to is measured against
 * the invoice the sales data reads now, never stored with them (D4). Their
 * factory refuses what the HTTP validation already refuses, as
 * `SettlementTerm` does.
 */
export class InvoiceTerms {
  private constructor(private readonly terms: readonly InvoiceTerm[]) {}

  static of(terms: readonly InvoiceTerm[]): InvoiceTerms {
    if (terms.length === 0) {
      throw new Error("An invoice's terms have at least one instalment");
    }
    return new InvoiceTerms(
      terms.map(({ amount, methods, due }) => {
        assertTermAmount(amount);
        if (due.basis === 'after-invoice') assertDueDays(due.days);
        return { amount, methods: orderedMethods(methods), due };
      }),
    );
  }

  /** In the user's order. */
  list(): readonly InvoiceTerm[] {
    return [...this.terms];
  }

  titles(): string[] {
    return this.terms.map((_term, index) => instalmentTitle(index + 1));
  }

  /** The instalments against the invoice's unlinked amount and date, in order. */
  resolve(
    invoice: Pick<UnlinkedInvoice, 'date' | 'amount'>,
  ): ResolvedInvoiceTerm[] {
    const amounts = termAmountsAgainst(invoice.amount, this.amounts());
    const titles = this.titles();
    return this.terms.map((term, index) => ({
      title: titles[index],
      amount: amounts[index],
      dueDate:
        term.due.basis === 'date'
          ? term.due.date
          : invoice.date.plusDays(term.due.days),
      methods: term.methods,
    }));
  }

  /**
   * Refuses, in the contract's order: more than one remainder; a fixed due
   * date before the invoice; the other instalments adding up to more than
   * the unlinked amount or — with no remainder — to anything but it (I5); a
   * remainder coming to nothing, or beside percentages reaching 100; an
   * instalment coming to 0.
   */
  assertAcceptable(
    invoice: Pick<UnlinkedInvoice, 'reference' | 'date' | 'amount'>,
  ): void {
    const { reference } = invoice;
    const amounts = this.amounts();
    const remainders = amounts.filter(
      (amount) => amount.kind === 'remainder',
    ).length;
    if (remainders > 1) {
      throw new SettlementTermsMultipleRemainders(reference);
    }
    if (
      this.terms.some(
        ({ due }) => due.basis === 'date' && due.date.isBefore(invoice.date),
      )
    ) {
      throw new InvoiceTermDueBeforeInvoice(reference);
    }
    const resolved = termAmountsAgainst(invoice.amount, amounts);
    const others = sumWithoutRemainder(resolved, amounts);
    if (
      others > invoice.amount ||
      (remainders === 0 && others !== invoice.amount)
    ) {
      throw new InvoiceTermsTotalMismatch(reference);
    }
    if (
      remainders === 1 &&
      (others === invoice.amount || percentSum(amounts) >= 100)
    ) {
      throw new SettlementRemainderZero(reference);
    }
    if (resolved.some((amount) => amount <= 0n)) {
      throw new SettlementAmountZero(reference);
    }
  }

  private amounts(): TermAmount[] {
    return this.terms.map((term) => term.amount);
  }
}
