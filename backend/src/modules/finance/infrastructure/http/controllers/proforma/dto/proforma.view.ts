import {
  ProformaDetail,
  ProformaListItem,
} from '@finance/application/queries/proforma.read-model';
import type { ProformaFlag } from '@finance/domain/value/proforma-flags';
import { PROFORMA_FLAGS } from '@finance/domain/value/proforma-flags';
import { ProformaMove } from '@finance/domain/value/proforma-move';
import type {
  ProformaMoveName,
  ProformaStatusName,
} from '@finance/domain/value/proforma-status-name';
import {
  PROFORMA_MOVE_NAMES,
  PROFORMA_STATUS_NAMES,
} from '@finance/domain/value/proforma-status-name';
import { ProformaSummary } from '@finance/domain/value/proforma-summary';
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
      finalAmount: exactNumber(proforma),
      status: item.status,
      approvalDate: item.approvalDate?.asString() ?? null,
      flags: [...item.flags],
    };
  }
}

export class ProformaMoveView {
  @ApiProperty({ enum: [...PROFORMA_MOVE_NAMES], example: 'approve' })
  move: ProformaMoveName;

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
    description: 'Every move’s but an approval’s',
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

  static of(detail: ProformaDetail): ProformaDetailView {
    return {
      ...ProformaView.of(detail),
      allowedMoves: [...detail.allowedMoves],
      history: detail.history.map((move) => ProformaMoveView.of(move)),
    };
  }
}

/**
 * The amount as a JSON number — exactly, or not at all: a bigint beyond
 * `Number.MAX_SAFE_INTEGER` would be rounded silently, so it throws instead
 * (a 500, logged by the controller).
 */
function exactNumber(proforma: ProformaSummary): number {
  const amount = proforma.finalAmount;
  if (
    amount > BigInt(Number.MAX_SAFE_INTEGER) ||
    amount < BigInt(Number.MIN_SAFE_INTEGER)
  ) {
    throw new Error(
      `Pro-forma ${proforma.number}'s final amount ${amount} is beyond what a JSON number carries exactly`,
    );
  }
  return Number(amount);
}

export class ProformaListView {
  @ApiProperty({ type: ProformaView, isArray: true })
  items: ProformaView[];
}
