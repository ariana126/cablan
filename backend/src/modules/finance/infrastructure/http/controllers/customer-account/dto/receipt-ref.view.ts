import { ReceiptReference } from '@finance/application/queries/proforma.read-model';
import { ApiProperty } from '@nestjs/swagger';

/** (Area 4) a receipt as a reference to it reads — in a settlement, a history entry, a pro-forma's obligation. */
export class ReceiptRefView {
  @ApiProperty({
    description: 'Nosa’s key for the receipt — opaque, never parsed',
    example: 'ln-884213',
  })
  reference: string;

  @ApiProperty({
    description:
      '«چک <number>» for a split cheque, «دریافت سند <voucher>» (« (<k>)» when the customer has several lines in it), or «دریافت <reference>» when Nosa no longer holds it',
    example: 'دریافت سند 520',
  })
  label: string;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Nosa’s description of it; null for a split cheque or none',
    example: 'واریز به ملی 6007',
  })
  description: string | null;

  @ApiProperty({
    description: 'Whether Nosa still holds it',
    example: true,
  })
  inNosa: boolean;

  static of(receipt: ReceiptReference): ReceiptRefView {
    return {
      reference: receipt.reference,
      label: receipt.label,
      description: receipt.description,
      inNosa: receipt.inNosa,
    };
  }
}
