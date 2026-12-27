import { ProformaLinesReading } from '@finance/application/queries/proforma.read-model';
import {
  PROFORMA_LINE_KINDS,
  ProformaLine,
  type ProformaLineKind,
} from '@finance/domain/value/proforma-line';
import { exactRials } from '@finance/infrastructure/http/exact-rials';
import { ApiProperty } from '@nestjs/swagger';

export class ProformaLineView {
  @ApiProperty({
    enum: PROFORMA_LINE_KINDS,
    description: 'An adjustment is an addition or deduction, with no goods',
  })
  kind: ProformaLineKind;

  @ApiProperty({ type: String, nullable: true, example: '101' })
  goodsCode: string | null;

  @ApiProperty({ description: 'The goods’ name, or the adjustment’s title' })
  title: string;

  @ApiProperty({
    type: String,
    nullable: true,
    example: '12.5',
    description: 'A decimal, as a string so that it is never rounded',
  })
  quantity: string | null;

  @ApiProperty({ type: String, nullable: true, example: 'متر' })
  unit: string | null;

  @ApiProperty({ type: Number, nullable: true, description: 'In Rial' })
  unitPrice: number | null;

  @ApiProperty({ description: 'In Rial' })
  discount: number;

  @ApiProperty({ description: 'In Rial' })
  tax: number;

  @ApiProperty({ description: 'In Rial' })
  fare: number;

  @ApiProperty({
    description: 'In Rial: the line’s price − discount + tax + fare',
  })
  amount: number;

  static of(line: ProformaLine, owner: string): ProformaLineView {
    return {
      kind: line.kind,
      goodsCode: line.goods?.code ?? null,
      title: line.title,
      quantity: line.quantity,
      unit: line.unit,
      unitPrice:
        line.unitPrice === null
          ? null
          : exactRials(line.unitPrice, `the unit price of ${owner}`),
      discount: exactRials(line.discount, `the discount of ${owner}`),
      tax: exactRials(line.tax, `the tax of ${owner}`),
      fare: exactRials(line.fare, `the fare of ${owner}`),
      amount: exactRials(line.amount, `the line amount of ${owner}`),
    };
  }
}

export class ProformaLinesView {
  @ApiProperty({ type: ProformaLineView, isArray: true })
  items: ProformaLineView[];

  @ApiProperty({ description: 'In Rial: the sum of the line amounts' })
  total: number;

  static of(
    reading: ProformaLinesReading,
    reference: string,
  ): ProformaLinesView {
    const owner = `pro-forma ${reference}`;
    return {
      items: reading.items.map((line) => ProformaLineView.of(line, owner)),
      total: exactRials(reading.total, `the lines of ${owner}`),
    };
  }
}
