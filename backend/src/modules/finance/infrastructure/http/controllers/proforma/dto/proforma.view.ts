import {
  ProformaDetail,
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
import { ApiProperty } from '@nestjs/swagger';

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
    description: 'In Rial, as Nosa stores it',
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
      'What needs follow-up as of today in Tehran, in this order; the expiry flags only while awaiting or approved',
    example: ['no-validity-date'],
  })
  flags: ProformaFlag[];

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
    };
  }
}

export class ProformaMoveView {
  @ApiProperty({
    enum: [...PROFORMA_HISTORY_MOVES],
    description:
      'A status move, or (area 2) a save of its terms or deliveries, the status unchanged',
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

  static of(move: ProformaMove): ProformaMoveView {
    return {
      move: move.move,
      fromStatus: move.fromStatus,
      toStatus: move.toStatus,
      by: move.by.name,
      at: move.at.toISOString(),
      reason: move.reason,
      approvalDate: move.approvalDate?.asString() ?? null,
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

  static of(obligation: Obligation, proforma: string): ObligationView {
    return {
      termTitle: obligation.termTitle,
      kind: obligation.kind,
      amount: exactRials(obligation.amount, proforma),
      dueDate: obligation.dueDate.asString(),
      methods: [...obligation.methods],
      state: obligation.state,
      outReason: obligation.outReason,
      outAt: obligation.outAt?.toISOString() ?? null,
    };
  }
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
      'Active first in term order, then those taken out — the most recently taken out first; [] when none',
  })
  obligations: ObligationView[];

  static of(detail: ProformaDetail): ProformaDetailView {
    const { number, paymentTerms } = detail.proforma;
    return {
      ...ProformaView.of(detail),
      allowedMoves: [...detail.allowedMoves],
      history: detail.history.map((move) => ProformaMoveView.of(move)),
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
        ObligationView.of(obligation, number),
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
