import {
  ConversionProposalReading,
  ObligationInvoices,
  ObligationSettlementDetail,
  ObligationSettlementReading,
  ProformaDetail,
  ProformaInvoice,
  ProformaListItem,
} from '@finance/application/queries/proforma.read-model';
import { Delivery } from '@finance/domain/value/delivery-schedule';
import type {
  ObligationKind,
  ObligationOutReason,
  ObligationState,
} from '@finance/domain/value/obligation';
import {
  Obligation,
  OBLIGATION_KINDS,
  OBLIGATION_OUT_REASONS,
  OBLIGATION_STATES,
} from '@finance/domain/value/obligation';
import type { ProformaFlag } from '@finance/domain/value/proforma-flags';
import { PROFORMA_FLAGS } from '@finance/domain/value/proforma-flags';
import { ProformaMove } from '@finance/domain/value/proforma-move';
import type {
  ProformaHistoryMove,
  ProformaMoveName,
  ProformaStatusName,
} from '@finance/domain/value/proforma-status-name';
import {
  PROFORMA_HISTORY_MOVES,
  PROFORMA_MOVE_NAMES,
  PROFORMA_STATUS_NAMES,
} from '@finance/domain/value/proforma-status-name';
import type {
  AmountKind,
  DueBasis,
  PaymentMethod,
  TermAmount,
} from '@finance/domain/value/settlement-term';
import {
  AMOUNT_KINDS,
  DUE_BASES,
  PAYMENT_METHODS,
} from '@finance/domain/value/settlement-term';
import {
  ResolvedSettlement,
  ResolvedTerm,
} from '@finance/domain/value/settlement-terms';
import { exactRials as exactRialsOf } from '@finance/infrastructure/http/exact-rials';
import { ApiProperty } from '@nestjs/swagger';

import { ReceiptRefView } from '../../customer-account/dto/receipt-ref.view';
import {
  ReturnPartView,
  SalesReturnRefView,
} from '../../customer-account/dto/return.view';
import {
  EndingView,
  LinkView,
  ProformaRefView,
  TermsProposalView,
} from './proforma-link.view';

export class ProformaCustomerView {
  @ApiProperty({ type: String, nullable: true, example: '02/1/001' })
  detailCode: string | null;

  @ApiProperty({ type: String, nullable: true, example: 'بازرگانی آرین سیم' })
  name: string | null;
}

export class ProformaView {
  @ApiProperty({
    description: 'The source’s key for the document — opaque, never parsed',
  })
  reference: string;

  @ApiProperty({ example: '1405091401' })
  number: string;

  @ApiProperty({ format: 'date', example: '2026-12-05' })
  date: string;

  @ApiProperty({ type: String, format: 'date', nullable: true, example: null })
  validUntil: string | null;

  @ApiProperty({
    type: ProformaCustomerView,
    description: 'Both null when the customer matches no detail account',
  })
  customer: ProformaCustomerView;

  @ApiProperty({
    description: 'In Rial',
    example: 168_520_000,
  })
  finalAmount: number;

  @ApiProperty({
    enum: [...PROFORMA_STATUS_NAMES],
    description: 'Its commercial status; awaiting when nobody has acted on it',
    example: 'awaiting',
  })
  status: ProformaStatusName;

  @ApiProperty({
    type: String,
    format: 'date',
    nullable: true,
    description:
      'The day it was approved; kept while void or closed after an approval, cleared by a step back',
    example: null,
  })
  approvalDate: string | null;

  @ApiProperty({
    enum: [...PROFORMA_FLAGS],
    isArray: true,
    description:
      'What needs follow-up as of today in Tehran, in this order; the expiry flags only while awaiting',
    example: ['no-validity-date'],
  })
  flags: ProformaFlag[];

  @ApiProperty({
    type: 'integer',
    minimum: 0,
    description:
      'The invoices Nosa links to it now, plus those of an active conversion it no longer links: the rows of its page’s invoices; 0 when none',
    example: 2,
  })
  invoiceCount: number;

  static of(item: ProformaListItem): ProformaView {
    const { proforma } = item;
    return {
      reference: proforma.reference,
      number: proforma.number,
      date: proforma.date.asString(),
      validUntil: proforma.validUntil?.asString() ?? null,
      customer: {
        detailCode: proforma.customer?.detailCode ?? null,
        name: proforma.customer?.name ?? null,
      },
      finalAmount: exactRials(
        proforma.finalAmount,
        proforma.number,
        'final amount',
      ),
      status: item.status,
      approvalDate: item.approvalDate?.asString() ?? null,
      flags: [...item.flags],
      invoiceCount: item.invoiceCount,
    };
  }
}

/** An invoice as an obligation or a history entry names it (area 3). */
export class InvoiceRefView {
  @ApiProperty({
    description: 'Nosa’s key for the invoice — opaque, never parsed',
    example: 'inv-1405100101',
  })
  reference: string;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'null when Nosa no longer links it to this pro-forma',
    example: '1405100101',
  })
  number: string | null;

  static of(
    reference: string | null,
    numbers: ReadonlyMap<string, string>,
  ): InvoiceRefView | null {
    return reference === null
      ? null
      : { reference, number: numbers.get(reference) ?? null };
  }
}

export class ProformaMoveView {
  @ApiProperty({
    enum: [...PROFORMA_HISTORY_MOVES],
    description:
      'A status move, (area 2) a save of its terms or deliveries, or (area 3) an invoice’s conversion or its undo, or (area 7) goods put back into forecast by a return’s decision or taken out by its undo, or (area 7b) a link to an old pro-forma made or removed, the status unchanged',
    example: 'approve',
  })
  move: ProformaHistoryMove;

  @ApiProperty({ enum: [...PROFORMA_STATUS_NAMES], example: 'awaiting' })
  fromStatus: ProformaStatusName;

  @ApiProperty({ enum: [...PROFORMA_STATUS_NAMES], example: 'approved' })
  toStatus: ProformaStatusName;

  @ApiProperty({
    description: 'The name of the user who made it, as it stood then',
    example: 'کریمی',
  })
  by: string;

  @ApiProperty({
    format: 'date-time',
    example: '2026-12-20T06:30:00.000Z',
  })
  at: string;

  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'Every move’s but an approval’s; a terms or deliveries save’s once approved',
    example: null,
  })
  reason: string | null;

  @ApiProperty({
    type: String,
    format: 'date',
    nullable: true,
    description: 'An approval’s only',
    example: '2026-12-18',
  })
  approvalDate: string | null;

  @ApiProperty({
    type: InvoiceRefView,
    nullable: true,
    description: 'The invoice of a convert-invoice or undo-conversion entry',
    example: null,
  })
  invoice: InvoiceRefView | null;

  @ApiProperty({
    type: SalesReturnRefView,
    nullable: true,
    description:
      'The return of a decide-return or undo-return entry; null for any other',
  })
  salesReturn: SalesReturnRefView | null;

  @ApiProperty({
    type: ProformaRefView,
    nullable: true,
    description:
      '(Area 7b) the old pro-forma of a link-replacement, link-add-on or remove-link entry, or the new one whose replacement made this void or close; null for any other',
  })
  linkedProforma: ProformaRefView | null;

  static of(
    move: ProformaMove,
    invoiceNumbers: ReadonlyMap<string, string> = new Map(),
    historyReturns: ProformaDetail['historyReturns'] = new Map(),
    proformaNumbers: ProformaDetail['proformaNumbers'] = new Map(),
  ): ProformaMoveView {
    return {
      move: move.move,
      fromStatus: move.fromStatus,
      toStatus: move.toStatus,
      by: move.by.name,
      at: move.at.toISOString(),
      reason: move.reason,
      approvalDate: move.approvalDate?.asString() ?? null,
      invoice: InvoiceRefView.of(move.invoiceReference, invoiceNumbers),
      salesReturn: SalesReturnRefView.orNull(
        historyReturns.get(move.returnDecisionId ?? '') ?? null,
      ),
      linkedProforma:
        move.linkedReference === undefined
          ? null
          : {
              reference: move.linkedReference,
              number: proformaNumbers.get(move.linkedReference) ?? null,
            },
    };
  }
}

export class SettlementTermView {
  @ApiProperty({
    description:
      'Computed: «پیش‌پرداخت» (numbered when there are several), else «قسط n» in order',
    example: 'پیش‌پرداخت',
  })
  title: string;

  @ApiProperty({ example: true })
  prepayment: boolean;

  @ApiProperty({ enum: [...AMOUNT_KINDS], example: 'percentage' })
  amountKind: AmountKind;

  @ApiProperty({
    type: Number,
    nullable: true,
    description:
      'Rials for a fixed amount, the whole percentage for a percentage, null for the remainder',
    example: 30,
  })
  amount: number | null;

  @ApiProperty({
    description:
      'In Rial, against the final amount now; a remainder may be ≤ 0 once Nosa’s amount fell',
    example: 49_776_000,
  })
  resolvedAmount: number;

  @ApiProperty({ enum: [...PAYMENT_METHODS], isArray: true, example: ['cash'] })
  methods: PaymentMethod[];

  @ApiProperty({ enum: [...DUE_BASES], example: 'after-approval' })
  dueBasis: DueBasis;

  @ApiProperty({ type: String, format: 'date', nullable: true, example: null })
  dueDate: string | null;

  @ApiProperty({ type: Number, nullable: true, example: 3 })
  dueDays: number | null;

  @ApiProperty({ type: Number, nullable: true, example: null })
  deliveryNumber: number | null;

  @ApiProperty({
    type: String,
    format: 'date',
    nullable: true,
    description:
      'When it falls due; null while that cannot be computed (no approval date, its delivery undated)',
    example: '2026-12-13',
  })
  dueOn: string | null;

  static of(resolved: ResolvedTerm, proforma: string): SettlementTermView {
    const { term } = resolved;
    const { amount, due } = term;
    return {
      title: resolved.title,
      prepayment: term.prepayment,
      amountKind: amount.kind,
      amount: amountAsEntered(amount, proforma),
      resolvedAmount: exactRials(resolved.resolvedAmount, proforma),
      methods: [...term.methods],
      dueBasis: due.basis,
      dueDate: due.basis === 'date' ? due.date.asString() : null,
      dueDays: due.basis === 'date' ? null : due.days,
      deliveryNumber: term.deliveryNumber(),
      dueOn: resolved.dueOn?.asString() ?? null,
    };
  }
}

export class SettlementTermsView {
  @ApiProperty({
    type: SettlementTermView,
    isArray: true,
    description: 'In the user’s order',
  })
  terms: SettlementTermView[];

  @ApiProperty({
    description: 'The resolved amounts’ sum',
    example: 165_920_000,
  })
  total: number;

  @ApiProperty({ description: 'Nosa’s final amount now', example: 165_920_000 })
  finalAmount: number;

  @ApiProperty({
    description:
      'The total equals the final amount, every amount is above 0, and every delivery a term follows is dated',
    example: true,
  })
  complete: boolean;

  static of(
    settlement: ResolvedSettlement,
    proforma: string,
  ): SettlementTermsView {
    return {
      terms: settlement.terms.map((term) =>
        SettlementTermView.of(term, proforma),
      ),
      total: exactRials(settlement.total, proforma),
      finalAmount: exactRials(settlement.finalAmount, proforma, 'final amount'),
      complete: settlement.complete,
    };
  }
}

export class DeliveryView {
  @ApiProperty({
    description: 'Unique in the schedule, never renumbered',
    example: 1,
  })
  number: number;

  @ApiProperty({
    type: String,
    format: 'date',
    nullable: true,
    description: 'null while «نامشخص»',
    example: '2026-12-26',
  })
  date: string | null;

  @ApiProperty({ type: String, nullable: true, example: 'مرحله اول' })
  note: string | null;

  static of(delivery: Delivery): DeliveryView {
    return {
      number: delivery.number,
      date: delivery.date?.asString() ?? null,
      note: delivery.note,
    };
  }
}

export class ObligationView {
  @ApiProperty({
    description: 'Its identity, given when it was made',
    example: '6f1c1f5e-7a8b-4c2d-9e3f-0a1b2c3d4e5f',
  })
  id: string;

  @ApiProperty({
    description: 'Its term’s title when it was made',
    example: 'پیش‌پرداخت',
  })
  termTitle: string;

  @ApiProperty({ enum: [...OBLIGATION_KINDS], example: 'firm' })
  kind: ObligationKind;

  @ApiProperty({ description: 'In Rial', example: 49_776_000 })
  amount: number;

  @ApiProperty({ format: 'date', example: '2026-12-13' })
  dueDate: string;

  @ApiProperty({ enum: [...PAYMENT_METHODS], isArray: true, example: ['cash'] })
  methods: PaymentMethod[];

  @ApiProperty({ enum: [...OBLIGATION_STATES], example: 'active' })
  state: ObligationState;

  @ApiProperty({
    enum: [...OBLIGATION_OUT_REASONS],
    nullable: true,
    description: 'What took it out of the totals; null while active',
    example: null,
  })
  outReason: ObligationOutReason | null;

  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    example: null,
  })
  outAt: string | null;

  @ApiProperty({
    type: InvoiceRefView,
    nullable: true,
    description: 'The invoice a firm obligation came from (area 3)',
    example: null,
  })
  invoice: InvoiceRefView | null;

  @ApiProperty({
    type: InvoiceRefView,
    nullable: true,
    description:
      'The invoice whose conversion took it out, set when outReason is converted',
    example: null,
  })
  outInvoice: InvoiceRefView | null;

  @ApiProperty({
    type: Number,
    nullable: true,
    description:
      '(Area 4) in Rial: its active allocations and credit spends from every customer account; null for a forecast',
    example: 13_000_000,
  })
  settled: number | null;

  @ApiProperty({
    type: Number,
    nullable: true,
    description:
      '(Area 7b) in Rial: what a close released of it, no longer owed; null for a forecast',
    example: 0,
  })
  released: number | null;

  @ApiProperty({
    type: Number,
    nullable: true,
    description:
      '(Area 4) in Rial: amount − settled − released; null for a forecast',
    example: 36_776_000,
  })
  stillOwed: number | null;

  @ApiProperty({
    type: () => ObligationSettlementView,
    isArray: true,
    description:
      '(Area 4) its active settlements, oldest first; [] for a forecast',
  })
  settlements: ObligationSettlementView[];

  static of(
    obligation: Obligation,
    proforma: string,
    invoices: ObligationInvoices | undefined = undefined,
    invoiceNumbers: ReadonlyMap<string, string> = new Map(),
    settlement: ObligationSettlementDetail | undefined = undefined,
  ): ObligationView {
    return {
      id: obligation.id.asString(),
      termTitle: obligation.termTitle,
      kind: obligation.kind,
      amount: exactRials(obligation.amount, proforma),
      dueDate: obligation.dueDate.asString(),
      methods: [...obligation.methods],
      state: obligation.state,
      outReason: obligation.outReason,
      outAt: obligation.outAt?.toISOString() ?? null,
      invoice: InvoiceRefView.of(invoices?.invoice ?? null, invoiceNumbers),
      outInvoice: InvoiceRefView.of(
        invoices?.outInvoice ?? null,
        invoiceNumbers,
      ),
      settled:
        settlement === undefined
          ? null
          : exactRials(settlement.settled, proforma, 'settled amount'),
      released:
        settlement === undefined
          ? null
          : exactRials(settlement.released, proforma, 'released amount'),
      stillOwed:
        settlement === undefined
          ? null
          : exactRials(settlement.stillOwed, proforma, 'amount still owed'),
      settlements: (settlement?.settlements ?? []).map((each) =>
        ObligationSettlementView.of(each, `pro-forma ${proforma}`),
      ),
    };
  }
}

/** (Area 4) one active settlement of a firm obligation. */
export class ObligationSettlementView {
  @ApiProperty({ example: '9d0e3a52-1f4b-4c6e-8a7d-2b5c9e1f0a3d' })
  id: string;

  @ApiProperty({
    enum: ['allocation', 'credit-spend', 'return'],
    example: 'allocation',
  })
  kind: 'allocation' | 'credit-spend' | 'return';

  @ApiProperty({ description: 'In Rial', example: 13_000_000 })
  amount: number;

  @ApiProperty({
    description: 'The customer account it came from: its detail code',
    example: '02/1/002',
  })
  accountDetailCode: string;

  @ApiProperty({
    type: ReceiptRefView,
    nullable: true,
    description: 'An allocation’s receipt; null for a credit spend or a return',
  })
  receipt: ReceiptRefView | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'A return’s number; null for any other, or when Nosa no longer holds the return',
    example: null,
  })
  returnNumber: string | null;

  static of(
    settlement: ObligationSettlementReading,
    /** The obligation's document, as an amount too large for JSON names it. */
    owner: string,
  ): ObligationSettlementView {
    return {
      id: settlement.id,
      kind: settlement.kind,
      amount: exactRialsOf(settlement.amount, owner),
      accountDetailCode: settlement.accountDetailCode,
      receipt:
        settlement.receipt === null
          ? null
          : ReceiptRefView.of(settlement.receipt),
      returnNumber: settlement.returnNumber,
    };
  }
}

/** An invoice of a pro-forma (area 3). */
export class ProformaInvoiceView {
  @ApiProperty({
    description: 'Nosa’s key for the invoice — opaque, never parsed',
    example: 'inv-1405100101',
  })
  reference: string;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'null when Nosa no longer links it to this pro-forma',
    example: '1405100101',
  })
  number: string | null;

  @ApiProperty({
    type: String,
    format: 'date',
    nullable: true,
    example: '2026-12-23',
  })
  date: string | null;

  @ApiProperty({
    type: Number,
    nullable: true,
    description: 'In Rial, its lines from this pro-forma; null when not linked',
    example: 10_000_000,
  })
  amountForProforma: number | null;

  @ApiProperty({
    type: Number,
    nullable: true,
    description: 'In Rial, every line; null when not linked',
    example: 12_000_000,
  })
  totalAmount: number | null;

  @ApiProperty({
    description: 'Nosa links it to this pro-forma now',
    example: true,
  })
  linked: boolean;

  @ApiProperty({ enum: ['converted', 'not-converted'], example: 'converted' })
  status: 'converted' | 'not-converted';

  @ApiProperty({
    description: 'Every condition of a conversion holds now',
    example: false,
  })
  canConvert: boolean;

  @ApiProperty({
    description: 'Converted, and the pro-forma approved',
    example: true,
  })
  canUndo: boolean;

  @ApiProperty({
    type: ReturnPartView,
    isArray: true,
    description: 'What was returned of it on this pro-forma',
  })
  returns: ReturnPartView[];

  static of(invoice: ProformaInvoice, proforma: string): ProformaInvoiceView {
    return {
      reference: invoice.reference,
      number: invoice.number,
      date: invoice.date?.asString() ?? null,
      amountForProforma:
        invoice.amountForProforma === null
          ? null
          : exactRials(invoice.amountForProforma, proforma),
      totalAmount:
        invoice.totalAmount === null
          ? null
          : exactRials(invoice.totalAmount, proforma),
      linked: invoice.linked,
      status: invoice.status,
      canConvert: invoice.canConvert,
      canUndo: invoice.canUndo,
      returns: invoice.returns.map((part) => ReturnPartView.of(part)),
    };
  }
}

/** (Area 7b) each `null` when the pro-forma's status does not allow the move. */
export class ProformaEndingsView {
  @ApiProperty({ type: EndingView, nullable: true })
  void: EndingView | null;

  @ApiProperty({ type: EndingView, nullable: true })
  close: EndingView | null;
}

export class ProformaDetailView extends ProformaView {
  @ApiProperty({
    enum: [...PROFORMA_MOVE_NAMES],
    isArray: true,
    description: 'The moves its status allows now, in this order',
    example: ['approve', 'void'],
  })
  allowedMoves: ProformaMoveName[];

  @ApiProperty({
    type: ProformaMoveView,
    isArray: true,
    description: 'Its moves, newest first',
  })
  history: ProformaMoveView[];

  @ApiProperty({
    description:
      'Its record’s version, 0 while nobody has acted on it; every write bumps it. The PUTs send it back as expectedVersion',
    example: 0,
  })
  version: number;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Nosa’s payment method for it, read live',
    example: null,
  })
  nosaPaymentMethod: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Nosa’s description of it, read live',
    example: null,
  })
  nosaDescription: string | null;

  @ApiProperty({
    type: SettlementTermsView,
    nullable: true,
    description: 'null while no terms were ever saved',
  })
  settlementTerms: SettlementTermsView | null;

  @ApiProperty({
    type: DeliveryView,
    isArray: true,
    description: 'Its delivery schedule by number; [] when none',
  })
  deliveries: DeliveryView[];

  @ApiProperty({
    type: ObligationView,
    isArray: true,
    description:
      'Active first — firm before forecast: firms of the terms in term order, then firms from invoices by conversion order, then forecasts in term order — then those taken out, the most recently taken out first; [] when none',
  })
  obligations: ObligationView[];

  @ApiProperty({
    type: ProformaInvoiceView,
    isArray: true,
    description:
      'Every invoice Nosa links to it now, then any of an active conversion Nosa no longer links; by date, then number, unlinked last; [] when none',
  })
  invoices: ProformaInvoiceView[];

  @ApiProperty({
    type: ProformaEndingsView,
    description: '(Area 7b) what voiding or closing it now would do',
  })
  endings: ProformaEndingsView;

  @ApiProperty({
    type: LinkView,
    nullable: true,
    description:
      '(Area 7b) the old pro-forma this one replaces or adds to; null when none',
  })
  link: LinkView | null;

  @ApiProperty({
    type: LinkView,
    isArray: true,
    description:
      '(Area 7b) the new pro-formas linked to this one: its replacement, then its add-ons by number',
  })
  linkedFrom: LinkView[];

  @ApiProperty({
    description:
      '(Area 7b) it may be linked to an old one: awaiting or approved, with a customer and no link yet',
    example: true,
  })
  canLink: boolean;

  @ApiProperty({
    type: TermsProposalView,
    nullable: true,
    description:
      '(Area 7b) an add-on’s without terms of its own, from its original’s; null when there is nothing to offer',
  })
  termsProposal: TermsProposalView | null;

  static of(detail: ProformaDetail): ProformaDetailView {
    const { number, paymentTerms } = detail.proforma;
    return {
      ...ProformaView.of(detail),
      allowedMoves: [...detail.allowedMoves],
      history: detail.history.map((move) =>
        ProformaMoveView.of(
          move,
          detail.invoiceNumbers,
          detail.historyReturns,
          detail.proformaNumbers,
        ),
      ),
      version: detail.version,
      nosaPaymentMethod: paymentTerms.method,
      nosaDescription: paymentTerms.description,
      settlementTerms:
        detail.settlement === null
          ? null
          : SettlementTermsView.of(detail.settlement, number),
      deliveries: detail.deliveries.map((delivery) =>
        DeliveryView.of(delivery),
      ),
      obligations: detail.obligations.map((obligation) =>
        ObligationView.of(
          obligation,
          number,
          detail.obligationInvoices.get(obligation.id.asString()),
          detail.invoiceNumbers,
          detail.obligationSettlements.get(obligation.id.asString()),
        ),
      ),
      invoices: detail.invoices.map((invoice) =>
        ProformaInvoiceView.of(invoice, number),
      ),
      endings: {
        void: EndingView.orNull(detail.endings.void, `pro-forma ${number}`),
        close: EndingView.orNull(detail.endings.close, `pro-forma ${number}`),
      },
      link: detail.link === null ? null : LinkView.of(detail.link),
      linkedFrom: detail.linkedFrom.map((link) => LinkView.of(link)),
      canLink: detail.canLink,
      termsProposal: TermsProposalView.orNull(
        detail.termsProposal,
        `pro-forma ${number}`,
      ),
    };
  }
}

/** Fixed Rials or the whole percentage; `null` for the remainder. */
function amountAsEntered(amount: TermAmount, proforma: string): number | null {
  if (amount.kind === 'fixed') return exactRials(amount.rials, proforma);
  if (amount.kind === 'percentage') return amount.percent;
  return null;
}

/**
 * An amount of pro-forma `proforma` (`what`, for the message) as a JSON number — exactly, or not at
 * all: a bigint beyond `Number.MAX_SAFE_INTEGER` would be rounded silently,
 * so it throws instead (a 500, logged by the controller).
 */
function exactRials(
  amount: bigint,
  proforma: string,
  what = 'an amount',
): number {
  if (
    amount > BigInt(Number.MAX_SAFE_INTEGER) ||
    amount < BigInt(Number.MIN_SAFE_INTEGER)
  ) {
    throw new Error(
      `Pro-forma ${proforma}'s ${what} ${amount} is beyond what a JSON number carries exactly`,
    );
  }
  return Number(amount);
}

export class ProformaListView {
  @ApiProperty({ type: ProformaView, isArray: true })
  items: ProformaView[];
}

/** The invoice a proposal is for, as Nosa links it now. */
export class ProposalInvoiceView {
  @ApiProperty({ example: 'inv-1405100101' })
  reference: string;

  @ApiProperty({ example: '1405100101' })
  number: string;

  @ApiProperty({ format: 'date', example: '2026-12-23' })
  date: string;

  @ApiProperty({ example: 10_000_000 })
  amountForProforma: number;

  @ApiProperty({ example: 12_000_000 })
  totalAmount: number;
}

export class ProposedFirmView {
  @ApiProperty({ example: 1 })
  termPosition: number;

  @ApiProperty({ example: 'قسط 1' })
  termTitle: string;

  @ApiProperty({ description: 'In Rial', example: 7_000_000 })
  amount: number;

  @ApiProperty({ format: 'date', example: '2027-01-22' })
  dueDate: string;

  @ApiProperty({
    enum: [...PAYMENT_METHODS],
    isArray: true,
    example: ['cheque'],
  })
  methods: PaymentMethod[];
}

export class ProposedShrinkView {
  @ApiProperty({ description: 'The active forecast’s id' })
  obligationId: string;

  @ApiProperty({ example: 'قسط 1' })
  termTitle: string;

  @ApiProperty({ example: 35_000_000 })
  currentAmount: number;

  @ApiProperty({ example: 7_000_000 })
  shrink: number;

  @ApiProperty({ example: 28_000_000 })
  remainingAmount: number;

  @ApiProperty({ format: 'date', example: '2027-01-25' })
  remainderDueDate: string;
}

/** The proposal for converting one invoice (area 3, design §5.2), never stored. */
export class ConversionProposalView {
  @ApiProperty({ type: ProposalInvoiceView })
  invoice: ProposalInvoiceView;

  @ApiProperty({
    description: 's, deducted from the invoice for the prepayment',
    example: 3_000_000,
  })
  prepaymentShare: number;

  @ApiProperty({
    description: 'Pp − U: the prepayment share left before this invoice',
    example: 30_000_000,
  })
  prepaymentShareLeft: number;

  @ApiProperty({ description: 'f = I − s', example: 7_000_000 })
  convertible: number;

  @ApiProperty({
    type: ProposedFirmView,
    isArray: true,
    description: 'In term order; a row rounding to 0 left out',
  })
  firm: ProposedFirmView[];

  @ApiProperty({
    type: ProposedShrinkView,
    isArray: true,
    description: 'Every active forecast, in term order, a shrink of 0 included',
  })
  shrinks: ProposedShrinkView[];

  @ApiProperty({
    description: 'min(f, Σ active forecasts)',
    example: 7_000_000,
  })
  shrinkTotal: number;

  @ApiProperty({ description: 'f − shrinkTotal', example: 0 })
  surplus: number;

  @ApiProperty({
    description: 'The record’s version, sent back as expectedVersion',
    example: 3,
  })
  version: number;

  static of(
    reading: ConversionProposalReading,
    proforma: string,
  ): ConversionProposalView {
    const { invoice, proposal } = reading;
    const rials = (amount: bigint) => exactRials(amount, proforma);
    return {
      invoice: {
        reference: invoice.reference,
        number: invoice.number,
        date: invoice.date.asString(),
        amountForProforma: rials(invoice.amountForProforma),
        totalAmount: rials(invoice.totalAmount),
      },
      prepaymentShare: rials(proposal.prepaymentShare),
      prepaymentShareLeft: rials(proposal.prepaymentShareLeft),
      convertible: rials(proposal.convertible),
      firm: proposal.firm.map((row) => ({
        termPosition: row.termPosition,
        termTitle: row.termTitle,
        amount: rials(row.amount),
        dueDate: row.dueDate.asString(),
        methods: [...row.methods],
      })),
      shrinks: proposal.shrinks.map((row) => ({
        obligationId: row.obligationId,
        termTitle: row.termTitle,
        currentAmount: rials(row.currentAmount),
        shrink: rials(row.shrink),
        remainingAmount: rials(row.remainingAmount),
        remainderDueDate: row.remainderDueDate.asString(),
      })),
      shrinkTotal: rials(proposal.shrinkTotal),
      surplus: rials(proposal.surplus),
      version: reading.version,
    };
  }
}
