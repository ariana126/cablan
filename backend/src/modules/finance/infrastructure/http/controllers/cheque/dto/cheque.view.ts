import {
  ChequeList,
  ChequeListItem,
} from '@finance/application/queries/cheque.read-model';
import {
  BOUNCED_CHEQUE_FLAGS,
  type BouncedChequeFlag,
} from '@finance/domain/value/account-flags';
import {
  CHEQUE_STATES,
  type ChequeState,
} from '@finance/domain/value/cheque-standing';
import { SalesPlanCustomerView } from '@finance/infrastructure/http/controllers/sales-plan/dto/sales-plan.view';
import { exactRials } from '@finance/infrastructure/http/exact-rials';
import { ApiProperty } from '@nestjs/swagger';

export class ChequeListItemView {
  @ApiProperty({ example: 'chq-530-594227' })
  reference: string;

  @ApiProperty({ example: '594227' })
  number: string;

  @ApiProperty({ type: SalesPlanCustomerView })
  customer: SalesPlanCustomerView;

  @ApiProperty({ format: 'date', example: '2026-12-15' })
  receivedOn: string;

  @ApiProperty({ format: 'date', example: '2027-01-22' })
  dueDate: string;

  @ApiProperty({ description: 'In Rial', example: 8_000_000 })
  amount: number;

  @ApiProperty({
    description:
      'In Rial: neither allocated nor moved to credit; 0 while a bounce is in force, or set aside',
    example: 8_000_000,
  })
  unallocated: number;

  @ApiProperty({ enum: [...CHEQUE_STATES], example: 'passed-on' })
  state: ChequeState;

  @ApiProperty({
    type: String,
    format: 'date',
    nullable: true,
    description: 'The day of the bounce in force; null for none',
    example: null,
  })
  bouncedOn: string | null;

  @ApiProperty({ description: 'Set aside from sales', example: false })
  setAside: boolean;

  @ApiProperty({
    enum: [...BOUNCED_CHEQUE_FLAGS],
    nullable: true,
    description: 'Set while a bounced cheque something was paid with is owed',
    example: null,
  })
  flag: BouncedChequeFlag | null;

  static of(item: ChequeListItem): ChequeListItemView {
    const of = `cheque ${item.reference}`;
    return {
      reference: item.reference,
      number: item.number,
      customer: SalesPlanCustomerView.of(item.customer),
      receivedOn: item.receivedOn.asString(),
      dueDate: item.dueDate.asString(),
      amount: exactRials(item.amount, of),
      unallocated: exactRials(item.unallocated, of),
      state: item.state,
      bouncedOn: item.bouncedOn?.asString() ?? null,
      setAside: item.setAside,
      flag: item.flag,
    };
  }
}

export class MismatchedLinesView {
  @ApiProperty({
    description:
      'The lines unlike their voucher’s cheques, those set aside not counted',
    example: 1,
  })
  count: number;

  @ApiProperty({ description: 'In Rial', example: 4_000_000 })
  amount: number;
}

/** «چک‌های دریافتی» (area 8). */
export class ChequeListView {
  @ApiProperty({
    format: 'date',
    description: 'The start date: a cheque received before it is not here',
    example: '2026-10-23',
  })
  receivedFrom: string;

  @ApiProperty({
    format: 'date',
    description: 'Today in Tehran',
    example: '2026-12-31',
  })
  today: string;

  @ApiProperty({
    type: MismatchedLinesView,
    description: 'Not among the items: such a line has no due date',
  })
  mismatchedLines: MismatchedLinesView;

  @ApiProperty({
    type: ChequeListItemView,
    isArray: true,
    description: 'By due date, number, then reference, whatever their state',
  })
  items: ChequeListItemView[];

  static of(list: ChequeList): ChequeListView {
    return {
      receivedFrom: list.receivedFrom.asString(),
      today: list.today.asString(),
      mismatchedLines: {
        count: list.mismatchedLines.count,
        amount: exactRials(
          list.mismatchedLines.amount,
          'the mismatched cheque lines',
        ),
      },
      items: list.items.map((item) => ChequeListItemView.of(item)),
    };
  }
}
