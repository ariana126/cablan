import type { InvoiceStatus } from '@finance/application/queries/invoice.read-model';
import {
  INVOICE_STATUSES,
  InvoiceDetail,
  InvoiceListItem,
  InvoiceObligation,
  OpenProforma,
} from '@finance/application/queries/invoice.read-model';
import type { InvoiceAction } from '@finance/domain/invoice-agreement.aggregate';
import {
  INVOICE_ACTIONS,
  InvoiceEntry,
} from '@finance/domain/invoice-agreement.aggregate';
import type { InvoiceFlag } from '@finance/domain/value/invoice-flags';
import { INVOICE_FLAGS } from '@finance/domain/value/invoice-flags';
import type { InvoiceDueBasis } from '@finance/domain/value/invoice-terms';
import {
  INVOICE_DUE_BASES,
  InvoiceTerm,
  InvoiceTerms,
} from '@finance/domain/value/invoice-terms';
import type { ObligationState } from '@finance/domain/value/obligation';
import { OBLIGATION_STATES } from '@finance/domain/value/obligation';
import type {
  AmountKind,
  PaymentMethod,
  TermAmount,
} from '@finance/domain/value/settlement-term';
import {
  AMOUNT_KINDS,
  PAYMENT_METHODS,
} from '@finance/domain/value/settlement-term';
import { exactRials } from '@finance/infrastructure/http/exact-rials';
import { ApiProperty } from '@nestjs/swagger';

import { ReturnPartView } from '../../customer-account/dto/return.view';
import { ObligationSettlementView } from '../../proforma/dto/proforma.view';

export class InvoiceCustomerView {
  @ApiProperty({ example: '02/5/700' })
  detailCode: string;

  @ApiProperty({ type: String, nullable: true, example: 'پناهنده' })
  name: string | null;
}

/** An invoice without a pro-forma as the list shows it (area 3b). */
export class InvoiceListItemView {
  @ApiProperty({
    description: 'Nosa’s key for the invoice — opaque, never parsed',
    example: 'inv-10800',
  })
  reference: string;

  @ApiProperty({
    description: 'false when Nosa has it no more, or before the start date',
    example: true,
  })
  inNosa: boolean;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'null when not in Nosa, as the date, customer and amounts',
    example: '10800',
  })
  number: string | null;

  @ApiProperty({
    type: String,
    format: 'date',
    nullable: true,
    example: '2026-12-24',
  })
  date: string | null;

  @ApiProperty({
    type: InvoiceCustomerView,
    nullable: true,
    description: 'null too for a customer without a detail code',
  })
  customer: InvoiceCustomerView | null;

  @ApiProperty({
    type: Number,
    nullable: true,
    description: 'In Rial, the part no pro-forma stands behind now',
    example: 50_000_000,
  })
  amount: number | null;

  @ApiProperty({
    type: Number,
    nullable: true,
    description: 'In Rial, the whole invoice',
    example: 50_000_000,
  })
  totalAmount: number | null;

  @ApiProperty({ enum: [...INVOICE_STATUSES], example: 'with-terms' })
  status: InvoiceStatus;

  @ApiProperty({
    type: Number,
    nullable: true,
    description: 'In Rial, of its active obligations; null without terms',
    example: 45_000_000,
  })
  stillOwed: number | null;

  @ApiProperty({ enum: [...INVOICE_FLAGS], isArray: true, example: [] })
  flags: InvoiceFlag[];

  static of(item: InvoiceListItem): InvoiceListItemView {
    const { reference, invoice } = item;
    const rials = (amount: bigint) => exactRials(amount, ownerOf(reference));
    return {
      reference,
      inNosa: invoice !== null,
      number: invoice?.number ?? null,
      date: invoice?.date.asString() ?? null,
      customer: invoice?.customer
        ? {
            detailCode: invoice.customer.detailCode,
            name: invoice.customer.name,
          }
        : null,
      amount: invoice === null ? null : rials(invoice.amount),
      totalAmount: invoice === null ? null : rials(invoice.totalAmount),
      status: item.status,
      stillOwed: item.stillOwed === null ? null : rials(item.stillOwed),
      flags: [...item.flags],
    };
  }
}

export class InvoiceListView {
  @ApiProperty({ type: InvoiceListItemView, isArray: true })
  items: InvoiceListItemView[];
}

/** One instalment of the terms in force, as entered. */
export class InvoiceTermView {
  @ApiProperty({ example: 'قسط 1' })
  title: string;

  @ApiProperty({ enum: [...AMOUNT_KINDS], example: 'percentage' })
  amountKind: AmountKind;

  @ApiProperty({
    type: Number,
    nullable: true,
    description:
      'Rials for a fixed amount, the percentage for a percentage, null for the remainder',
    example: 40,
  })
  amount: number | null;

  @ApiProperty({ enum: [...PAYMENT_METHODS], isArray: true, example: ['cash'] })
  methods: PaymentMethod[];

  @ApiProperty({ enum: [...INVOICE_DUE_BASES], example: 'after-invoice' })
  dueBasis: InvoiceDueBasis;

  @ApiProperty({
    type: String,
    format: 'date',
    nullable: true,
    description: 'A fixed date’s, else null',
    example: null,
  })
  dueDate: string | null;

  @ApiProperty({
    type: Number,
    nullable: true,
    description: 'Days after the invoice’s date, else null',
    example: 0,
  })
  dueDays: number | null;

  static of(
    { amount, methods, due }: InvoiceTerm,
    title: string,
    reference: string,
  ): InvoiceTermView {
    return {
      title,
      amountKind: amount.kind,
      amount: amountAsEntered(amount, reference),
      methods: [...methods],
      dueBasis: due.basis,
      dueDate: due.basis === 'date' ? due.date.asString() : null,
      dueDays: due.basis === 'date' ? null : due.days,
    };
  }
}

export class InvoiceObligationView {
  @ApiProperty({ example: '5a0b6e0e-6b7c-4f0a-9a3e-0c1d2e3f4a5b' })
  id: string;

  @ApiProperty({ example: 'قسط 1' })
  title: string;

  @ApiProperty({ description: 'In Rial', example: 20_000_000 })
  amount: number;

  @ApiProperty({ type: String, format: 'date', example: '2026-12-24' })
  dueDate: string;

  @ApiProperty({ enum: [...PAYMENT_METHODS], isArray: true, example: ['cash'] })
  methods: PaymentMethod[];

  @ApiProperty({ enum: [...OBLIGATION_STATES], example: 'active' })
  state: ObligationState;

  @ApiProperty({
    description: 'In Rial, from every customer account',
    example: 5_000_000,
  })
  settled: number;

  @ApiProperty({ description: 'In Rial', example: 15_000_000 })
  stillOwed: number;

  @ApiProperty({
    type: ObligationSettlementView,
    isArray: true,
    description: 'Its active settlements, oldest first',
  })
  settlements: ObligationSettlementView[];

  static of(
    { obligation, settlement }: InvoiceObligation,
    reference: string,
  ): InvoiceObligationView {
    const rials = (amount: bigint) => exactRials(amount, ownerOf(reference));
    return {
      id: obligation.id.asString(),
      title: obligation.termTitle,
      amount: rials(obligation.amount),
      dueDate: obligation.dueDate.asString(),
      methods: [...obligation.methods],
      state: obligation.state,
      settled: rials(settlement.settled),
      stillOwed: rials(settlement.stillOwed),
      settlements: settlement.settlements.map((each) =>
        ObligationSettlementView.of(each, ownerOf(reference)),
      ),
    };
  }
}

/** An approved pro-forma of the customer not fully invoiced yet: the invoice may really belong to it. */
export class OpenProformaView {
  @ApiProperty({ example: 'in-memory-2' })
  proformaReference: string;

  @ApiProperty({ example: '1405090201' })
  proformaNumber: string;

  @ApiProperty({
    description:
      'In Rial, its active obligations less the invoices converted on it; above 0',
    example: 80_000_000,
  })
  amount: number;

  static of(open: OpenProforma): OpenProformaView {
    return {
      proformaReference: open.proformaReference,
      proformaNumber: open.proformaNumber,
      amount: exactRials(open.amount, `pro-forma ${open.proformaReference}`),
    };
  }
}

export class InvoiceHistoryEntryView {
  @ApiProperty({ enum: [...INVOICE_ACTIONS], example: 'register-terms' })
  action: InvoiceAction;

  @ApiProperty({ description: 'Their name as it stood then', example: 'کریمی' })
  by: string;

  @ApiProperty({
    type: String,
    format: 'date-time',
    example: '2026-12-31T06:30:00.000Z',
  })
  at: string;

  @ApiProperty({ type: String, nullable: true, example: null })
  reason: string | null;

  static of(entry: InvoiceEntry): InvoiceHistoryEntryView {
    return {
      action: entry.action,
      by: entry.by.name,
      at: entry.at.toISOString(),
      reason: entry.reason,
    };
  }
}

/** One invoice's page (area 3b). */
export class InvoiceDetailView extends InvoiceListItemView {
  @ApiProperty({
    description: 'Sent back as `expectedVersion`; 0 with no record',
    example: 1,
  })
  version: number;

  // eslint-disable-next-line @darraghor/nestjs-typed/api-property-returning-array-should-set-array -- an array, or null: the rule misreads the union
  @ApiProperty({
    type: InvoiceTermView,
    isArray: true,
    nullable: true,
    description: 'null when none are in force',
  })
  terms: InvoiceTermView[] | null;

  @ApiProperty({
    type: InvoiceObligationView,
    isArray: true,
    description: 'Active first, then those out; each in term order',
  })
  obligations: InvoiceObligationView[];

  @ApiProperty({
    type: OpenProformaView,
    isArray: true,
    description:
      'The customer’s approved pro-formas not fully invoiced, by number',
  })
  openProformas: OpenProformaView[];

  @ApiProperty({
    description:
      'In Nosa, with a part without a pro-forma, nothing settled and no return of its own part decided',
    example: true,
  })
  canSaveTerms: boolean;

  @ApiProperty({
    description:
      'Terms in force, nothing settled and no return of its own part decided',
    example: true,
  })
  canRemoveTerms: boolean;

  @ApiProperty({
    type: ReturnPartView,
    isArray: true,
    description:
      'Its sales returns, of its own part and of its pro-formas’ alike — newest first, those not in Nosa last',
  })
  returns: ReturnPartView[];

  @ApiProperty({
    type: InvoiceHistoryEntryView,
    isArray: true,
    description: 'Newest first',
  })
  history: InvoiceHistoryEntryView[];

  static ofDetail(detail: InvoiceDetail): InvoiceDetailView {
    return {
      ...InvoiceListItemView.of(detail),
      version: detail.version,
      terms: termViews(detail.terms, detail.reference),
      obligations: detail.obligations.map((each) =>
        InvoiceObligationView.of(each, detail.reference),
      ),
      openProformas: detail.openProformas.map((open) =>
        OpenProformaView.of(open),
      ),
      canSaveTerms: detail.canSaveTerms,
      canRemoveTerms: detail.canRemoveTerms,
      returns: detail.returns.map((part) => ReturnPartView.of(part)),
      history: detail.history.map((entry) => InvoiceHistoryEntryView.of(entry)),
    };
  }
}

function termViews(
  terms: InvoiceTerms | null,
  reference: string,
): InvoiceTermView[] | null {
  if (terms === null) return null;
  const titles = terms.titles();
  return terms
    .list()
    .map((term, index) => InvoiceTermView.of(term, titles[index], reference));
}

function amountAsEntered(amount: TermAmount, reference: string): number | null {
  if (amount.kind === 'fixed') {
    return exactRials(amount.rials, ownerOf(reference));
  }
  return amount.kind === 'percentage' ? amount.percent : null;
}

/** The invoice, as an amount too large for JSON names it in the log. */
function ownerOf(reference: string): string {
  return `invoice ${reference}`;
}
