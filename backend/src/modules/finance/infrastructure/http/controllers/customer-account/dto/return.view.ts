import type {
  ReturnBlock,
  ReturnStatus,
} from '@finance/application/queries/return-part.read-model';
import {
  NumberedReference,
  RETURN_BLOCKS,
  RETURN_STATUSES,
  ReturnDecisionReading,
  ReturnPartReading,
  ReturnProposalReading,
  SalesReturnReference,
} from '@finance/application/queries/return-part.read-model';
import type { ReturnFlag } from '@finance/domain/value/return-flags';
import { RETURN_FLAGS } from '@finance/domain/value/return-flags';
import { exactRials } from '@finance/infrastructure/http/exact-rials';
import { ApiProperty } from '@nestjs/swagger';

/** An invoice or a pro-forma a sales return names (area 7). */
export class ReturnDocumentView {
  @ApiProperty({
    description: 'Nosa’s key for the document — opaque, never parsed',
    example: 'inv-10347',
  })
  reference: string;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'null when Nosa no longer gives it',
    example: '10347',
  })
  number: string | null;

  static of({ reference, number }: NumberedReference): ReturnDocumentView {
    return { reference, number };
  }

  static orNull(document: NumberedReference | null): ReturnDocumentView | null {
    return document === null ? null : ReturnDocumentView.of(document);
  }
}

/** The return a settlement or a history entry comes from (area 7). */
export class SalesReturnRefView {
  @ApiProperty({
    description: 'Nosa’s key for the return part — opaque, never parsed',
    example: 'ret-7811-10347-1405090801',
  })
  reference: string;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'null when Nosa no longer holds the return',
    example: '7811',
  })
  number: string | null;

  @ApiProperty({ type: ReturnDocumentView })
  invoice: ReturnDocumentView;

  static orNull(
    salesReturn: SalesReturnReference | null,
  ): SalesReturnRefView | null {
    return salesReturn === null
      ? null
      : {
          reference: salesReturn.reference,
          number: salesReturn.number,
          invoice: ReturnDocumentView.of(salesReturn.invoice),
        };
  }
}

export class ReturnProposalRowView {
  @ApiProperty({ example: '6f1c1f5e-7a8b-4c2d-9e3f-0a1b2c3d4e5f' })
  obligationId: string;

  @ApiProperty({ example: 'قسط 2 فاکتور 10347' })
  title: string;

  @ApiProperty({ format: 'date', example: '2027-02-21' })
  dueDate: string;

  @ApiProperty({ description: 'In Rial, above 0', example: 7_000_000 })
  stillOwed: number;

  @ApiProperty({
    description:
      'In Rial, what is proposed off it; 0 for none — a row of 0 is left out of the write',
    example: 7_000_000,
  })
  amount: number;
}

/** What deciding the return would do as proposed (area 7). */
export class ReturnProposalView {
  @ApiProperty({
    description: 'In Rial: what the rows must add up to, also once changed',
    example: 14_000_000,
  })
  reduction: number;

  @ApiProperty({
    description: 'In Rial: the rest, to the customer’s credit',
    example: 6_000_000,
  })
  credit: number;

  @ApiProperty({
    description:
      'Its pro-forma is approved: goods may go back into its forecast',
    example: true,
  })
  mayForecast: boolean;

  @ApiProperty({
    type: Number,
    nullable: true,
    description:
      'Sent back as forecast.expectedProformaVersion; null for an invoice without a pro-forma',
    example: 4,
  })
  proformaVersion: number | null;

  @ApiProperty({
    type: ReturnProposalRowView,
    isArray: true,
    description:
      'Every obligation of the invoice still owing, the latest due date first',
  })
  rows: ReturnProposalRowView[];

  static of(
    proposal: ReturnProposalReading,
    owner: string,
  ): ReturnProposalView {
    return {
      reduction: exactRials(proposal.reduction, owner),
      credit: exactRials(proposal.credit, owner),
      mayForecast: proposal.mayForecast,
      proformaVersion: proposal.proformaVersion,
      rows: proposal.rows.map((row) => ({
        obligationId: row.obligationId,
        title: row.title,
        dueDate: row.dueDate.asString(),
        stillOwed: exactRials(row.stillOwed, owner),
        amount: exactRials(row.amount, owner),
      })),
    };
  }
}

export class ReturnForecastView {
  @ApiProperty({ description: 'In Rial', example: 20_000_000 })
  amount: number;

  @ApiProperty({ format: 'date', example: '2027-03-10' })
  date: string;
}

/** The decision in force on a return (area 7). */
export class ReturnDecisionView {
  @ApiProperty({ example: '9d0e3a52-1f4b-4c6e-8a7d-2b5c9e1f0a3d' })
  id: string;

  @ApiProperty({
    description: 'In Rial: what it took off the invoice’s obligations',
    example: 14_000_000,
  })
  reduction: number;

  @ApiProperty({
    description: 'In Rial: what it gave as credit',
    example: 6_000_000,
  })
  credit: number;

  @ApiProperty({
    type: ReturnForecastView,
    nullable: true,
    description: 'What went back into the pro-forma’s forecast; null for none',
  })
  forecast: ReturnForecastView | null;

  @ApiProperty({ description: 'The name as it stood', example: 'کریمی' })
  by: string;

  @ApiProperty({ format: 'date-time', example: '2026-12-31T06:30:00.000Z' })
  at: string;

  @ApiProperty({
    type: Number,
    nullable: true,
    description:
      'Its pro-forma’s version now, sent back as the undo’s expectedProformaVersion; null for an invoice without a pro-forma',
    example: 5,
  })
  proformaVersion: number | null;

  static of(
    decision: ReturnDecisionReading,
    owner: string,
  ): ReturnDecisionView {
    return {
      id: decision.id,
      reduction: exactRials(decision.reduction, owner),
      credit: exactRials(decision.credit, owner),
      forecast:
        decision.forecast === null
          ? null
          : {
              amount: exactRials(decision.forecast.amount, owner),
              date: decision.forecast.date.asString(),
            },
      by: decision.by,
      at: decision.at.toISOString(),
      proformaVersion: decision.proformaVersion,
    };
  }
}

/** What one sales return takes from one invoice (area 7), on its customer's, pro-forma's and invoice's page. */
export class ReturnPartView {
  @ApiProperty({
    description: 'Nosa’s key for the return part — opaque, never parsed',
    example: 'ret-7811-10347-1405090801',
  })
  reference: string;

  @ApiProperty({
    description:
      'false when Nosa has it no more, or before the start date; it is then a decided one',
    example: true,
  })
  inNosa: boolean;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'null when not in Nosa, as the date and amount',
    example: '7811',
  })
  number: string | null;

  @ApiProperty({
    type: String,
    format: 'date',
    nullable: true,
    example: '2026-12-30',
  })
  date: string | null;

  @ApiProperty({
    type: Number,
    nullable: true,
    description: 'In Rial',
    example: 20_000_000,
  })
  amount: number | null;

  @ApiProperty({
    type: ReturnDocumentView,
    nullable: true,
    description: 'null when the invoice returned cannot be found',
  })
  invoice: ReturnDocumentView | null;

  @ApiProperty({
    type: ReturnDocumentView,
    nullable: true,
    description: 'null for goods no pro-forma stands behind',
  })
  proforma: ReturnDocumentView | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'The customer account that decided it, else its customer’s; null for a customer without a detail code',
    example: '02/1/002',
  })
  detailCode: string | null;

  @ApiProperty({ enum: [...RETURN_STATUSES], example: 'undecided' })
  status: ReturnStatus;

  @ApiProperty({
    enum: [...RETURN_FLAGS],
    isArray: true,
    description: 'In this fixed order',
    example: ['undecided-return'],
  })
  flags: ReturnFlag[];

  @ApiProperty({
    enum: [...RETURN_BLOCKS],
    nullable: true,
    description: 'Why an undecided one can’t be decided now; null when it can',
    example: null,
  })
  blockedBy: ReturnBlock | null;

  @ApiProperty({
    type: ReturnProposalView,
    nullable: true,
    description: 'null when blocked or not undecided',
  })
  proposal: ReturnProposalView | null;

  @ApiProperty({ type: ReturnDecisionView, nullable: true })
  decision: ReturnDecisionView | null;

  static of(part: ReturnPartReading): ReturnPartView {
    const owner = `sales return ${part.reference}`;
    return {
      reference: part.reference,
      inNosa: part.inNosa,
      number: part.number,
      date: part.date?.asString() ?? null,
      amount: part.amount === null ? null : exactRials(part.amount, owner),
      invoice: ReturnDocumentView.orNull(part.invoice),
      proforma: ReturnDocumentView.orNull(part.proforma),
      detailCode: part.detailCode,
      status: part.status,
      flags: [...part.flags],
      blockedBy: part.blockedBy,
      proposal:
        part.proposal === null
          ? null
          : ReturnProposalView.of(part.proposal, owner),
      decision:
        part.decision === null
          ? null
          : ReturnDecisionView.of(part.decision, owner),
    };
  }
}
