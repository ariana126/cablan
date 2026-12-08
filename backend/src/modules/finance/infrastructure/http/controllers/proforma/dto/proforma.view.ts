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

  static of(proforma: ProformaSummary): ProformaView {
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
