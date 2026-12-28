import {
  ReceiptTriageHistoryEntry,
  ReceiptTriageList,
  ReceiptTriageRow,
} from '@finance/application/queries/receipt-triage.read-model';
import { RECEIPT_KINDS, type ReceiptKind } from '@finance/domain/value/receipt';
import {
  RECEIPT_STATES,
  type ReceiptState,
  TRIAGE_DECISION_KINDS,
  type TriageDecisionKind,
} from '@finance/domain/value/triage-decision';
import { exactRials } from '@finance/infrastructure/http/exact-rials';
import { ApiProperty } from '@nestjs/swagger';

export class ReceiptTriageRowView {
  @ApiProperty({
    description:
      'Nosa’s key for the receipt — opaque, never parsed; sent back in a decision',
    example: 'ln-884213',
  })
  receipt: string;

  @ApiProperty({ example: '520' })
  voucherNumber: string;

  @ApiProperty({
    format: 'date',
    description: 'The voucher’s; the day a cheque was received',
    example: '2026-12-15',
  })
  date: string;

  @ApiProperty({
    description: 'The customer’s detail code; sent back in a decision',
    example: '02/1/002',
  })
  detailCode: string;

  @ApiProperty({ example: 'الکتریک پارس' })
  customerName: string;

  @ApiProperty({ enum: [...RECEIPT_KINDS], example: 'cash' })
  kind: ReceiptKind;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Nosa’s; null for a split cheque, or none',
    example: 'واریز به ملی 6007',
  })
  description: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'A split cheque’s; null for cash, and for a cheque line unlike its voucher’s cheques',
    example: null,
  })
  chequeNumber: string | null;

  @ApiProperty({
    type: String,
    format: 'date',
    nullable: true,
    description: 'Null when chequeNumber is',
    example: null,
  })
  chequeDueDate: string | null;

  @ApiProperty({ description: 'In Rial', example: 20_000_000 })
  amount: number;

  @ApiProperty({ enum: [...RECEIPT_STATES], example: 'pending' })
  state: ReceiptState;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'The latest decision’s; null for none, or while pending',
    example: null,
  })
  reason: string | null;

  @ApiProperty({
    description:
      'The customer’s account’s, sent back in a decision; 0 while it has no record. Every decision on any of the customer’s receipts moves it',
    example: 0,
  })
  version: number;

  static of(row: ReceiptTriageRow): ReceiptTriageRowView {
    const { receipt } = row;
    return {
      receipt: receipt.reference,
      voucherNumber: receipt.voucherNumber,
      date: receipt.date.asString(),
      detailCode: receipt.customer.detailCode,
      customerName: receipt.customer.name,
      kind: receipt.kind,
      description: receipt.description,
      chequeNumber: receipt.cheque?.number ?? null,
      chequeDueDate: receipt.cheque?.dueDate.asString() ?? null,
      amount: exactRials(receipt.amount, `receipt ${receipt.reference}`),
      state: row.state,
      reason: row.reason,
      version: row.version,
    };
  }
}

export class PendingReceiptsTotalView {
  @ApiProperty({ example: 3 })
  count: number;

  @ApiProperty({ description: 'In Rial', example: 35_000_000 })
  amount: number;
}

/** «دریافت پرداخت»: the customers' receipts and where their triage stands. */
export class ReceiptTriageListView {
  @ApiProperty({
    type: ReceiptTriageRowView,
    isArray: true,
    description:
      'By date and voucher, newest first, then by cheque number; no paging',
  })
  rows: ReceiptTriageRowView[];

  @ApiProperty({
    type: PendingReceiptsTotalView,
    description: 'Of the pending receipts among `rows`',
  })
  pendingTotal: PendingReceiptsTotalView;

  static of({ rows, pendingTotal }: ReceiptTriageList): ReceiptTriageListView {
    return {
      rows: rows.map((row) => ReceiptTriageRowView.of(row)),
      pendingTotal: {
        count: pendingTotal.count,
        amount: exactRials(pendingTotal.amount, 'the pending receipts'),
      },
    };
  }
}

export class ReceiptTriageHistoryEntryView {
  @ApiProperty({ description: 'The name as it stood', example: 'محمد' })
  by: string;

  @ApiProperty({ format: 'date-time', example: '2026-12-31T05:30:00.000Z' })
  at: string;

  @ApiProperty({ enum: [...TRIAGE_DECISION_KINDS], example: 'set-aside' })
  kind: TriageDecisionKind;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Null only for a pending receipt allocated to sales',
    example: 'واریز وام شریک است',
  })
  reason: string | null;

  static of(entry: ReceiptTriageHistoryEntry): ReceiptTriageHistoryEntryView {
    return {
      by: entry.by,
      at: entry.at.toISOString(),
      kind: entry.kind,
      reason: entry.reason,
    };
  }
}
