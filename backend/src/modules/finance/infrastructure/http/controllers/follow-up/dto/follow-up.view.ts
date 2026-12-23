import {
  FOLLOW_UP_KINDS,
  FollowUp,
  type FollowUpKind,
} from '@finance/domain/value/follow-ups';
import { SalesPlanCustomerView } from '@finance/infrastructure/http/controllers/sales-plan/dto/sales-plan.view';
import { exactRials } from '@finance/infrastructure/http/exact-rials';
import { ApiProperty } from '@nestjs/swagger';

/** One thing someone should do. */
export class FollowUpView {
  @ApiProperty({ enum: [...FOLLOW_UP_KINDS], example: 'invoice-to-convert' })
  kind: FollowUpKind;

  @ApiProperty({
    type: String,
    format: 'date',
    nullable: true,
    description:
      'A due date for a cheque or an obligation, a validity date for an expiring or expired pro-forma, an invoice’s or a return’s own; null for any other',
    example: '2026-12-23',
  })
  date: string | null;

  @ApiProperty({
    description: 'In Rial; 0 when what is wrong owes nothing',
    example: 20_000_000,
  })
  amount: number;

  @ApiProperty({
    type: SalesPlanCustomerView,
    nullable: true,
    description:
      'null for a document with no detail code, or a pro-forma Nosa no longer holds',
  })
  customer: SalesPlanCustomerView | null;

  @ApiProperty({
    description:
      'What it is about, by number — by reference when Nosa no longer holds it',
    example: 'فاکتور 10347 · 1405090801',
  })
  title: string;

  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'The pro-forma to open; when this and `invoiceReference` are null, the customer’s account, or nothing with no customer either',
    example: 'in-memory-1',
  })
  proformaReference: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'The invoice to open; never beside `proformaReference`',
    example: null,
  })
  invoiceReference: string | null;

  static of(item: FollowUp): FollowUpView {
    return {
      kind: item.kind,
      date: item.date?.asString() ?? null,
      amount: exactRials(item.amount, `the follow-up ${item.title}`),
      customer: SalesPlanCustomerView.orNull(item.customer),
      title: item.title,
      proformaReference: item.proformaReference,
      invoiceReference: item.invoiceReference,
    };
  }
}

/** «پیگیری‌ها» (area 8). */
export class FollowUpListView {
  @ApiProperty({
    type: FollowUpView,
    isArray: true,
    description:
      'By kind (in the order of the enum), date (oldest first, none last), amount (largest first), then title',
  })
  items: FollowUpView[];

  static of(items: readonly FollowUp[]): FollowUpListView {
    return { items: items.map((item) => FollowUpView.of(item)) };
  }
}
