import { SalesPlan } from '@finance/application/queries/sales-plan.read-model';
import {
  CHEQUE_STATES,
  type ChequeState,
} from '@finance/domain/value/cheque-standing';
import {
  PLAN_PERIOD_UNITS,
  type PlanPeriodUnit,
} from '@finance/domain/value/plan-periods';
import {
  DECISION_KINDS,
  type DecisionKind,
  PLAN_COLUMNS,
  PlanAmounts,
  type PlanColumn,
  PlanCustomer,
  PlanDecision,
  PlanEntry,
} from '@finance/domain/value/sales-plan';
import { exactRials } from '@finance/infrastructure/http/exact-rials';
import { ApiProperty } from '@nestjs/swagger';

const rials = (amount: bigint) => exactRials(amount, 'the sales plan');

export class SalesPlanCustomerView {
  @ApiProperty({ example: '02/1/002' })
  detailCode: string;

  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'As Nosa names the customer now; null when it names it nowhere',
    example: 'الکتریک پارس',
  })
  name: string | null;

  static of(customer: PlanCustomer): SalesPlanCustomerView {
    return { detailCode: customer.detailCode, name: customer.name };
  }

  static orNull(customer: PlanCustomer | null): SalesPlanCustomerView | null {
    return customer === null ? null : SalesPlanCustomerView.of(customer);
  }
}

/** The columns’ amounts, never added to one another. */
export class SalesPlanAmountsView {
  @ApiProperty({
    description: 'In Rial: cash and transfer receipts, whole, on their date',
    example: 20_000_000,
  })
  received: number;

  @ApiProperty({
    description:
      'In Rial: received cheques with no bounce in force, whole, on their due date',
    example: 8_000_000,
  })
  cheques: number;

  @ApiProperty({
    description:
      'In Rial: what active firm obligations still owe, on their due date',
    example: 14_000_000,
  })
  firm: number;

  @ApiProperty({
    description:
      'In Rial: what active forecast obligations still owe, on their due date',
    example: 21_000_000,
  })
  forecast: number;

  @ApiProperty({
    description:
      'In Rial: the part of `received` and `cheques` neither allocated nor moved to credit',
    example: 8_000_000,
  })
  unallocated: number;

  static ofAmounts(amounts: PlanAmounts): SalesPlanAmountsView {
    return {
      received: rials(amounts.received),
      cheques: rials(amounts.cheques),
      firm: rials(amounts.firm),
      forecast: rials(amounts.forecast),
      unallocated: rials(amounts.unallocated),
    };
  }
}

export class SalesPlanRowView extends SalesPlanAmountsView {
  @ApiProperty({ format: 'date', example: '2027-01-21' })
  from: string;

  @ApiProperty({ format: 'date', example: '2027-02-19' })
  to: string;
}

/** One record making up a figure: a receipt, a cheque or an obligation. */
export class SalesPlanEntryView {
  @ApiProperty({ enum: [...PLAN_COLUMNS], example: 'cheques' })
  column: PlanColumn;

  @ApiProperty({ format: 'date', example: '2027-01-22' })
  date: string;

  @ApiProperty({ description: 'In Rial', example: 8_000_000 })
  amount: number;

  @ApiProperty({
    description: 'In Rial; 0 for firm and forecast',
    example: 8_000_000,
  })
  unallocated: number;

  @ApiProperty({
    type: SalesPlanCustomerView,
    nullable: true,
    description: 'null for a pro-forma or an invoice with no detail code',
  })
  customer: SalesPlanCustomerView | null;

  @ApiProperty({
    description:
      '«چک <number>» for a cheque, Nosa’s description for any other receipt (else its label), «<obligation> · <pro-forma number>» for an obligation, «<obligation> · فاکتور <number>» for an invoice’s own',
    example: 'چک 594227',
  })
  title: string;

  @ApiProperty({
    enum: [...CHEQUE_STATES],
    nullable: true,
    description: 'null for anything but a cheque',
    example: 'passed-on',
  })
  chequeState: ChequeState | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'An obligation’s pro-forma; null for a receipt or an invoice’s own obligation',
    example: null,
  })
  proformaReference: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'The invoice whose own terms an obligation came from, to link to; null for anything else',
    example: null,
  })
  invoiceReference: string | null;

  static of(entry: PlanEntry): SalesPlanEntryView {
    return {
      column: entry.column,
      date: entry.date.asString(),
      amount: rials(entry.amount),
      unallocated: rials(entry.unallocated),
      customer: SalesPlanCustomerView.orNull(entry.customer),
      title: entry.title,
      chequeState: entry.chequeState,
      proformaReference: entry.proformaReference,
      invoiceReference: entry.invoiceReference,
    };
  }
}

/** An amount left out of the plan until someone decides on it. */
export class SalesPlanDecisionView {
  @ApiProperty({ enum: [...DECISION_KINDS], example: 'overdue-firm' })
  kind: DecisionKind;

  @ApiProperty({
    type: String,
    format: 'date',
    nullable: true,
    description:
      'An overdue obligation’s or a bounced cheque’s; null otherwise',
    example: '2026-12-06',
  })
  dueDate: string | null;

  @ApiProperty({ description: 'In Rial', example: 30_000_000 })
  amount: number;

  @ApiProperty({
    type: SalesPlanCustomerView,
    nullable: true,
    description:
      'null for a pro-forma or an invoice with no detail code, or one Nosa no longer holds',
  })
  customer: SalesPlanCustomerView | null;

  @ApiProperty({
    description:
      'A receipt or an obligation as an entry’s title reads, or «پیش‌فاکتور <number>» or «فاکتور <number>» (its reference when Nosa no longer holds it)',
    example: 'پیش‌پرداخت · 1405090801',
  })
  title: string;

  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'The pro-forma to decide it on; when this and `invoiceReference` are null, the customer’s account, or nothing with no customer either',
    example: 'in-memory-1',
  })
  proformaReference: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'The invoice with terms of its own to decide it on; null for anything else',
    example: null,
  })
  invoiceReference: string | null;

  static of(decision: PlanDecision): SalesPlanDecisionView {
    return {
      kind: decision.kind,
      dueDate: decision.dueDate?.asString() ?? null,
      amount: rials(decision.amount),
      customer: SalesPlanCustomerView.orNull(decision.customer),
      title: decision.title,
      proformaReference: decision.proformaReference,
      invoiceReference: decision.invoiceReference,
    };
  }
}

export class SalesPlanWaitingView {
  @ApiProperty({
    description:
      'In Rial: received money in the plan not allocated or moved to credit',
    example: 47_500_000,
  })
  unallocated: number;

  @ApiProperty({
    description: 'In Rial: the customers’ credit balances',
    example: 12_000_000,
  })
  credit: number;
}

export class SalesPlanInvoicesWithoutTermsView {
  @ApiProperty({
    description:
      'The invoices with a part no pro-forma stands behind and no settlement terms in force',
    example: 88,
  })
  count: number;

  @ApiProperty({
    description: 'In Rial: their lines with no series-20 pro-forma',
    example: 1_770_379_815_710,
  })
  amount: number;
}

/** «تراز فروش» (area 6). */
export class SalesPlanView {
  @ApiProperty({ enum: [...PLAN_PERIOD_UNITS], example: 'month' })
  by: PlanPeriodUnit;

  @ApiProperty({
    format: 'date',
    description: 'The range as applied: whole Jalali months by month',
    example: '2026-12-22',
  })
  from: string;

  @ApiProperty({ format: 'date', example: '2027-03-20' })
  to: string;

  @ApiProperty({
    type: String,
    format: 'date',
    nullable: true,
    description: 'The last entry’s date, whatever the range; null with none',
    example: '2027-02-24',
  })
  dataUntil: string | null;

  @ApiProperty({
    type: SalesPlanRowView,
    isArray: true,
    description: 'Every period of the range, empty or not',
  })
  rows: SalesPlanRowView[];

  @ApiProperty({ type: SalesPlanAmountsView, description: 'Over the range' })
  totals: SalesPlanAmountsView;

  @ApiProperty({
    type: SalesPlanEntryView,
    isArray: true,
    description: 'Those in the range, by date, column, then title',
  })
  entries: SalesPlanEntryView[];

  @ApiProperty({
    type: SalesPlanDecisionView,
    isArray: true,
    description:
      'What is left out of the plan, whatever the range — by kind, due date, then title',
  })
  decisions: SalesPlanDecisionView[];

  @ApiProperty({
    type: SalesPlanWaitingView,
    description: 'Received but settling nothing yet, whatever the range',
  })
  waiting: SalesPlanWaitingView;

  @ApiProperty({
    type: SalesPlanInvoicesWithoutTermsView,
    description: 'What the plan cannot see, whatever the range',
  })
  invoicesWithoutTerms: SalesPlanInvoicesWithoutTermsView;

  @ApiProperty({
    type: SalesPlanCustomerView,
    isArray: true,
    description:
      'Every customer with anything in the plan, whichever was asked for — by name, then code',
  })
  customers: SalesPlanCustomerView[];

  static of(plan: SalesPlan): SalesPlanView {
    return {
      by: plan.by,
      from: plan.from.asString(),
      to: plan.to.asString(),
      dataUntil: plan.dataUntil?.asString() ?? null,
      rows: plan.rows.map((row) => ({
        from: row.from.asString(),
        to: row.to.asString(),
        ...SalesPlanAmountsView.ofAmounts(row),
      })),
      totals: SalesPlanAmountsView.ofAmounts(plan.totals),
      entries: plan.entries.map((entry) => SalesPlanEntryView.of(entry)),
      decisions: plan.decisions.map((decision) =>
        SalesPlanDecisionView.of(decision),
      ),
      waiting: {
        unallocated: rials(plan.waiting.unallocated),
        credit: rials(plan.waiting.credit),
      },
      invoicesWithoutTerms: {
        count: plan.invoicesWithoutTerms.count,
        amount: rials(plan.invoicesWithoutTerms.amount),
      },
      customers: plan.customers.map((customer) =>
        SalesPlanCustomerView.of(customer),
      ),
    };
  }
}
