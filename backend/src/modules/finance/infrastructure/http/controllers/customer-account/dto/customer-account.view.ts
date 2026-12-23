import {
  AccountEntryReading,
  AccountObligationReading,
  CustomerAccountDetail,
  CustomerAccountListItem,
  CustomerStatementReading,
  ObligationReference,
  ReceiptReading,
  SettlementReading,
  StatementRowReading,
} from '@finance/application/queries/customer-account.read-model';
import {
  ACCOUNT_ACTIONS,
  type AccountAction,
} from '@finance/domain/value/account-entry';
import {
  CUSTOMER_ACCOUNT_FLAGS,
  CustomerAccountFlag,
  RECEIPT_FLAGS,
  ReceiptFlag,
} from '@finance/domain/value/account-flags';
import {
  ACCOUNT_SETTLEMENT_KINDS,
  type AccountSettlementKind,
} from '@finance/domain/value/account-settlement';
import {
  CHEQUE_STATES,
  type ChequeState,
} from '@finance/domain/value/cheque-standing';
import {
  STATEMENT_STATES,
  type StatementState,
  StatementTotals,
} from '@finance/domain/value/customer-statement';
import {
  OBLIGATION_KINDS,
  type ObligationKind,
} from '@finance/domain/value/obligation';
import { RECEIPT_KINDS, ReceiptKind } from '@finance/domain/value/receipt';
import {
  PAYMENT_METHODS,
  PaymentMethod,
} from '@finance/domain/value/settlement-term';
import { exactRials } from '@finance/infrastructure/http/exact-rials';
import { ApiProperty } from '@nestjs/swagger';

import { ProformaRefView } from '../../proforma/dto/proforma-link.view';
import { ReceiptRefView } from './receipt-ref.view';
import { ReturnPartView, SalesReturnRefView } from './return.view';

/** A customer in the list of customer accounts (area 4). */
export class CustomerAccountListItemView {
  @ApiProperty({
    description: 'The customer’s detail code',
    example: '02/1/002',
  })
  detailCode: string;

  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'As Nosa names the customer now; null when it names it nowhere',
    example: 'الکتریک پارس',
  })
  name: string | null;

  @ApiProperty({
    description: 'In Rial: its receipts’ unallocated amounts',
    example: 17_000_000,
  })
  unallocated: number;

  @ApiProperty({
    description:
      'In Rial: opening credit + active moves in and returns’ credit − active spends',
    example: 12_000_000,
  })
  creditBalance: number;

  @ApiProperty({
    description:
      'In Rial: what the active firm obligations of its pro-formas and invoices (its customer now) still owe',
    example: 36_776_000,
  })
  firmOutstanding: number;

  @ApiProperty({
    enum: [...CUSTOMER_ACCOUNT_FLAGS],
    isArray: true,
    description: 'In this fixed order',
    example: ['unallocated-receipt'],
  })
  flags: CustomerAccountFlag[];

  static of(item: CustomerAccountListItem): CustomerAccountListItemView {
    const of = `customer account ${item.detailCode}`;
    return {
      detailCode: item.detailCode,
      name: item.name,
      unallocated: exactRials(item.unallocated, of),
      creditBalance: exactRials(item.creditBalance, of),
      firmOutstanding: exactRials(item.firmOutstanding, of),
      flags: [...item.flags],
    };
  }
}

export class CustomerAccountListView {
  @ApiProperty({ type: CustomerAccountListItemView, isArray: true })
  items: CustomerAccountListItemView[];
}

export class ReceiptChequeView {
  @ApiProperty({ example: '594227' })
  number: string;

  @ApiProperty({ type: String, nullable: true, example: 'ملت' })
  bank: string | null;

  @ApiProperty({ format: 'date', example: '2026-10-18' })
  dueDate: string;

  @ApiProperty({
    enum: [...CHEQUE_STATES],
    description: 'What became of it, read from Nosa’s moves',
    example: 'bounced',
  })
  state: ChequeState;

  @ApiProperty({
    type: String,
    format: 'date',
    nullable: true,
    description:
      'The day of the bounce in force; null when it never bounced, or was cashed since',
    example: '2026-12-23',
  })
  bouncedOn: string | null;
}

export class SetAsideView {
  @ApiProperty({ description: 'The name as it stood', example: 'کریمی' })
  by: string;

  @ApiProperty({ format: 'date-time', example: '2026-12-21T06:30:00.000Z' })
  at: string;

  @ApiProperty({ example: 'پرداخت بابت قرارداد دیگر' })
  reason: string;
}

export class ReceiptView {
  @ApiProperty({
    description: 'Nosa’s key for the receipt — opaque, never parsed',
    example: 'ln-884213',
  })
  reference: string;

  @ApiProperty({
    enum: [...RECEIPT_KINDS],
    nullable: true,
    description: 'null when Nosa no longer holds it',
    example: 'cash',
  })
  kind: ReceiptKind | null;

  @ApiProperty({ example: true })
  inNosa: boolean;

  @ApiProperty({
    type: String,
    format: 'date',
    nullable: true,
    example: '2026-12-15',
  })
  date: string | null;

  @ApiProperty({ type: String, nullable: true, example: '520' })
  voucherNumber: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'null for a split cheque, or none',
    example: 'واریز به ملی 6007',
  })
  description: string | null;

  @ApiProperty({
    type: ReceiptChequeView,
    nullable: true,
    description: 'A split cheque’s own facts; null for a line',
    example: null,
  })
  cheque: ReceiptChequeView | null;

  @ApiProperty({
    type: Number,
    nullable: true,
    description: 'In Rial; null when Nosa no longer holds it',
    example: 30_000_000,
  })
  amount: number | null;

  @ApiProperty({
    description: 'In Rial: active allocations',
    example: 13_000_000,
  })
  allocated: number;

  @ApiProperty({ description: 'In Rial: active moves to credit', example: 0 })
  toCredit: number;

  @ApiProperty({
    description:
      'In Rial: max(0, amount − allocated − toCredit); 0 when set aside, a bounced cheque or not in Nosa',
    example: 17_000_000,
  })
  unallocated: number;

  @ApiProperty({
    type: SetAsideView,
    nullable: true,
    description: 'Who set it aside, when and why; null when it is not',
    example: null,
  })
  setAside: SetAsideView | null;

  @ApiProperty({
    enum: [...RECEIPT_FLAGS],
    isArray: true,
    description: 'In this fixed order',
    example: [],
  })
  flags: ReceiptFlag[];

  @ApiProperty({ example: true })
  canAllocate: boolean;

  @ApiProperty({ example: true })
  canMoveToCredit: boolean;

  @ApiProperty({ example: false })
  canSetAside: boolean;

  @ApiProperty({ example: false })
  canBringBack: boolean;

  @ApiProperty({
    description:
      'A bounced cheque of this customer with something active from it',
    example: false,
  })
  canReturnToUnpaid: boolean;

  @ApiProperty({
    description: 'The same, not yet awaiting collection for this bounce',
    example: false,
  })
  canAwaitCollection: boolean;

  static of(receipt: ReceiptReading, account: string): ReceiptView {
    return {
      reference: receipt.reference,
      kind: receipt.kind,
      inNosa: receipt.inNosa,
      date: receipt.date?.asString() ?? null,
      voucherNumber: receipt.voucherNumber,
      description: receipt.description,
      cheque:
        receipt.cheque === null
          ? null
          : {
              number: receipt.cheque.number,
              bank: receipt.cheque.bank,
              dueDate: receipt.cheque.dueDate.asString(),
              state: receipt.cheque.standing.state,
              bouncedOn: receipt.cheque.standing.bounce?.on.asString() ?? null,
            },
      amount:
        receipt.amount === null ? null : exactRials(receipt.amount, account),
      allocated: exactRials(receipt.allocated, account),
      toCredit: exactRials(receipt.toCredit, account),
      unallocated: exactRials(receipt.unallocated, account),
      setAside:
        receipt.setAside === null
          ? null
          : {
              by: receipt.setAside.by,
              at: receipt.setAside.at.toISOString(),
              reason: receipt.setAside.reason,
            },
      flags: [...receipt.flags],
      canAllocate: receipt.canAllocate,
      canMoveToCredit: receipt.canMoveToCredit,
      canSetAside: receipt.canSetAside,
      canBringBack: receipt.canBringBack,
      canReturnToUnpaid: receipt.canReturnToUnpaid,
      canAwaitCollection: receipt.canAwaitCollection,
    };
  }
}

export class ObligationRefView {
  @ApiProperty({
    type: String,
    nullable: true,
    description: 'null for an invoice’s own obligation (area 3b)',
    example: 'in-memory-2',
  })
  proformaReference: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'null when Nosa no longer holds the pro-forma, or for an invoice’s own obligation',
    example: '1405090801',
  })
  proformaNumber: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'The invoice whose own terms made it; null for a pro-forma’s obligation, a converted invoice’s included',
    example: null,
  })
  invoiceReference: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'null when Nosa no longer holds the invoice, or for a pro-forma’s obligation',
    example: null,
  })
  invoiceNumber: string | null;

  @ApiProperty({ example: '6f1c1f5e-7a8b-4c2d-9e3f-0a1b2c3d4e5f' })
  obligationId: string;

  @ApiProperty({
    description:
      'Its term’s title, with « فاکتور <number>» when it came from an invoice (its reference once Nosa no longer holds an invoice with terms of its own)',
    example: 'پیش‌پرداخت',
  })
  title: string;

  static of(obligation: ObligationReference): ObligationRefView {
    return {
      proformaReference: obligation.proformaReference,
      proformaNumber: obligation.proformaNumber,
      invoiceReference: obligation.invoiceReference,
      invoiceNumber: obligation.invoiceNumber,
      obligationId: obligation.obligationId,
      title: obligation.title,
    };
  }
}

export class AccountObligationView extends ObligationRefView {
  @ApiProperty({ description: 'In Rial', example: 49_776_000 })
  amount: number;

  @ApiProperty({ format: 'date', example: '2026-12-13' })
  dueDate: string;

  @ApiProperty({ enum: [...PAYMENT_METHODS], isArray: true, example: ['cash'] })
  methods: PaymentMethod[];

  @ApiProperty({
    description:
      'In Rial: active allocations and credit spends from every account',
    example: 13_000_000,
  })
  settled: number;

  @ApiProperty({
    description:
      '(Area 7b) in Rial: what its pro-forma’s close released, no longer owed',
    example: 0,
  })
  released: number;

  @ApiProperty({
    description: 'In Rial: amount − settled − released',
    example: 36_776_000,
  })
  stillOwed: number;

  static ofReading(
    obligation: AccountObligationReading,
    account: string,
  ): AccountObligationView {
    return {
      ...ObligationRefView.of(obligation),
      amount: exactRials(obligation.amount, account),
      dueDate: obligation.dueDate.asString(),
      methods: [...obligation.methods],
      settled: exactRials(obligation.settled, account),
      released: exactRials(obligation.released, account),
      stillOwed: exactRials(obligation.stillOwed, account),
    };
  }
}

/** (Area 8) one row of the statement. */
export class StatementRowView extends AccountObligationView {
  @ApiProperty({ enum: [...OBLIGATION_KINDS], example: 'firm' })
  kind: ObligationKind;

  @ApiProperty({
    enum: [...STATEMENT_STATES],
    description:
      'settled once nothing is owed; else overdue when due before today in Tehran',
    example: 'overdue',
  })
  state: StatementState;

  @ApiProperty({
    description:
      'Whether the totals count it: false when its document is not this customer’s now, or not in Nosa',
    example: true,
  })
  counted: boolean;

  static ofRow(row: StatementRowReading, account: string): StatementRowView {
    return {
      ...AccountObligationView.ofReading(row, account),
      kind: row.kind,
      state: row.state,
      counted: row.counted,
    };
  }
}

/** (Area 8) the counted rows’ totals, in Rial. */
export class StatementTotalsView {
  @ApiProperty({
    description: 'settled + released + stillOwed',
    example: 44_000_000,
  })
  amount: number;

  @ApiProperty({ example: 13_000_000 })
  settled: number;

  @ApiProperty({ example: 0 })
  released: number;

  @ApiProperty({ example: 31_000_000 })
  stillOwed: number;

  @ApiProperty({
    description: 'The part of stillOwed due before today in Tehran',
    example: 17_000_000,
  })
  overdue: number;

  static of(totals: StatementTotals, account: string): StatementTotalsView {
    return {
      amount: exactRials(totals.amount, account),
      settled: exactRials(totals.settled, account),
      released: exactRials(totals.released, account),
      stillOwed: exactRials(totals.stillOwed, account),
      overdue: exactRials(totals.overdue, account),
    };
  }
}

export class StatementInvoicesWithoutTermsView {
  @ApiProperty({
    description:
      'The customer’s invoices with a part no pro-forma stands behind and no settlement terms in force',
    example: 2,
  })
  count: number;

  @ApiProperty({
    description: 'In Rial: those parts, in no total of the statement',
    example: 15_000_000,
  })
  amount: number;
}

/** (Area 8) «صورت‌حساب تعهدات». */
export class CustomerStatementView {
  @ApiProperty({
    type: StatementRowView,
    isArray: true,
    description:
      'Every active obligation, paid ones too, by due date, document number, then term order',
  })
  rows: StatementRowView[];

  @ApiProperty({
    type: StatementTotalsView,
    description: 'Its stillOwed is firmOutstanding',
  })
  firm: StatementTotalsView;

  @ApiProperty({ type: StatementTotalsView })
  forecast: StatementTotalsView;

  @ApiProperty({ type: StatementInvoicesWithoutTermsView })
  invoicesWithoutTerms: StatementInvoicesWithoutTermsView;

  static of(
    statement: CustomerStatementReading,
    account: string,
  ): CustomerStatementView {
    return {
      rows: statement.rows.map((row) => StatementRowView.ofRow(row, account)),
      firm: StatementTotalsView.of(statement.firm, account),
      forecast: StatementTotalsView.of(statement.forecast, account),
      invoicesWithoutTerms: {
        count: statement.invoicesWithoutTerms.count,
        amount: exactRials(statement.invoicesWithoutTerms.amount, account),
      },
    };
  }
}

export class SettlementView {
  @ApiProperty({ example: '9d0e3a52-1f4b-4c6e-8a7d-2b5c9e1f0a3d' })
  id: string;

  @ApiProperty({ enum: [...ACCOUNT_SETTLEMENT_KINDS], example: 'allocation' })
  kind: AccountSettlementKind;

  @ApiProperty({ description: 'In Rial', example: 13_000_000 })
  amount: number;

  @ApiProperty({ format: 'date-time', example: '2026-12-21T06:30:00.000Z' })
  at: string;

  @ApiProperty({ description: 'The name as it stood', example: 'کریمی' })
  by: string;

  @ApiProperty({
    type: ReceiptRefView,
    nullable: true,
    description: 'An allocation’s and a move to credit’s receipt',
  })
  receipt: ReceiptRefView | null;

  @ApiProperty({
    type: ObligationRefView,
    nullable: true,
    description:
      'An allocation’s, a credit spend’s, a return’s and a release’s obligation',
  })
  obligation: ObligationRefView | null;

  @ApiProperty({
    type: SalesReturnRefView,
    nullable: true,
    description:
      'The return behind a return’s and a return credit’s; null for any other',
  })
  salesReturn: SalesReturnRefView | null;

  static of(settlement: SettlementReading, account: string): SettlementView {
    return {
      id: settlement.id,
      kind: settlement.kind,
      amount: exactRials(settlement.amount, account),
      at: settlement.at.toISOString(),
      by: settlement.by,
      receipt:
        settlement.receipt === null
          ? null
          : ReceiptRefView.of(settlement.receipt),
      obligation:
        settlement.obligation === null
          ? null
          : ObligationRefView.of(settlement.obligation),
      salesReturn: SalesReturnRefView.orNull(settlement.salesReturn),
    };
  }
}

export class AccountEntryView {
  @ApiProperty({ enum: [...ACCOUNT_ACTIONS], example: 'allocate' })
  action: AccountAction;

  @ApiProperty({ description: 'The name as it stood', example: 'کریمی' })
  by: string;

  @ApiProperty({ format: 'date-time', example: '2026-12-21T06:30:00.000Z' })
  at: string;

  @ApiProperty({ type: String, nullable: true, example: null })
  reason: string | null;

  @ApiProperty({
    type: Number,
    nullable: true,
    description:
      'In Rial; an opening credit’s is the new one, a free-proforma’s what went to credit or was released',
    example: 13_000_000,
  })
  amount: number | null;

  @ApiProperty({ type: ReceiptRefView, nullable: true })
  receipt: ReceiptRefView | null;

  @ApiProperty({ type: ObligationRefView, nullable: true })
  obligation: ObligationRefView | null;

  @ApiProperty({
    type: SalesReturnRefView,
    nullable: true,
    description:
      'The return a decide-return or undo-return entry is about; null for any other',
  })
  salesReturn: SalesReturnRefView | null;

  @ApiProperty({
    type: ProformaRefView,
    nullable: true,
    description:
      '(Area 7b) the pro-forma ended or reopened by a free-proforma or undo-release entry; null for any other',
  })
  proforma: ProformaRefView | null;

  static of(entry: AccountEntryReading, account: string): AccountEntryView {
    return {
      action: entry.action,
      by: entry.by,
      at: entry.at.toISOString(),
      reason: entry.reason,
      amount: entry.amount === null ? null : exactRials(entry.amount, account),
      receipt: entry.receipt === null ? null : ReceiptRefView.of(entry.receipt),
      obligation:
        entry.obligation === null
          ? null
          : ObligationRefView.of(entry.obligation),
      salesReturn: SalesReturnRefView.orNull(entry.salesReturn),
      proforma:
        entry.proforma === null
          ? null
          : {
              reference: entry.proforma.reference,
              number: entry.proforma.number,
            },
    };
  }
}

/** A customer's account page (area 4). */
export class CustomerAccountView extends CustomerAccountListItemView {
  @ApiProperty({
    description:
      'Its number of writes (0 with no record) — sent back as expectedVersion',
    example: 1,
  })
  version: number;

  @ApiProperty({ description: 'In Rial', example: 0 })
  openingCredit: number;

  @ApiProperty({ type: ReceiptView, isArray: true })
  receipts: ReceiptView[];

  @ApiProperty({ type: AccountObligationView, isArray: true })
  obligations: AccountObligationView[];

  @ApiProperty({
    type: CustomerStatementView,
    description:
      '(Area 8) every obligation, firm and forecast, with its state and totals; credit and unallocated receipts are not taken off',
  })
  statement: CustomerStatementView;

  @ApiProperty({
    type: SettlementView,
    isArray: true,
    description: 'The active settlements, newest first',
  })
  settlements: SettlementView[];

  @ApiProperty({
    type: ReturnPartView,
    isArray: true,
    description:
      'The customer’s sales returns, and those this account decided whatever became of them — newest first, those not in Nosa last',
  })
  returns: ReturnPartView[];

  @ApiProperty({
    type: AccountEntryView,
    isArray: true,
    description: 'Newest first, one entry per row of a write',
  })
  history: AccountEntryView[];

  static ofDetail(detail: CustomerAccountDetail): CustomerAccountView {
    const of = `customer account ${detail.detailCode}`;
    return {
      ...CustomerAccountListItemView.of(detail),
      version: detail.version,
      openingCredit: exactRials(detail.openingCredit, of),
      receipts: detail.receipts.map((receipt) => ReceiptView.of(receipt, of)),
      obligations: detail.obligations.map((obligation) =>
        AccountObligationView.ofReading(obligation, of),
      ),
      statement: CustomerStatementView.of(detail.statement, of),
      settlements: detail.settlements.map((settlement) =>
        SettlementView.of(settlement, of),
      ),
      returns: detail.returns.map((part) => ReturnPartView.of(part)),
      history: detail.history.map((entry) => AccountEntryView.of(entry, of)),
    };
  }
}
