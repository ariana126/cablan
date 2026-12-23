import {
  LinkCandidate,
  ProformaEndingReading,
  ProformaLinkReading,
  TermsProposalReading,
} from '@finance/application/queries/proforma-link.read-model';
import {
  ENDING_BLOCKERS,
  type EndingBlocker,
} from '@finance/domain/value/proforma-ending';
import { LINK_KINDS, type LinkKind } from '@finance/domain/value/proforma-link';
import {
  PROFORMA_STATUS_NAMES,
  type ProformaStatusName,
} from '@finance/domain/value/proforma-status-name';
import {
  AMOUNT_KINDS,
  type AmountKind,
  DUE_BASES,
  type DueBasis,
  PAYMENT_METHODS,
  type PaymentMethod,
} from '@finance/domain/value/settlement-term';
import { ProposedTerm } from '@finance/domain/value/terms-proposal';
import { exactRials } from '@finance/infrastructure/http/exact-rials';
import { ApiProperty } from '@nestjs/swagger';

/** The other pro-forma a history entry is about (area 7b). */
export class ProformaRefView {
  @ApiProperty({
    description: 'Nosa’s key for the pro-forma — opaque, never parsed',
    example: 'in-memory-1',
  })
  reference: string;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'null when Nosa no longer holds it',
    example: '1405090801',
  })
  number: string | null;
}

/** What an ending does to one prepayment. */
export class EndingRowView {
  @ApiProperty({ example: '6f1c1f5e-7a8b-4c2d-9e3f-0a1b2c3d4e5f' })
  obligationId: string;

  @ApiProperty({ example: 'پیش‌پرداخت' })
  title: string;

  @ApiProperty({
    description: 'In Rial, no longer owed; 0 for a void',
    example: 24_000_000,
  })
  released: number;

  @ApiProperty({
    description: 'In Rial, of its payments, back to the customer’s credit',
    example: 14_000_000,
  })
  toCredit: number;
}

/** What voiding or closing the pro-forma now would do (area 7b, design §5). */
export class EndingView {
  @ApiProperty({
    enum: [...ENDING_BLOCKERS],
    nullable: true,
    description:
      'What must be done first; then nothing below is computed. null when it can go ahead',
    example: null,
  })
  blockedBy: EndingBlocker | null;

  @ApiProperty({
    description:
      'In Rial, no longer owed: sent back as expectedReleased; 0 while blocked',
    example: 24_000_000,
  })
  released: number;

  @ApiProperty({
    description:
      'In Rial, what the customer’s credit goes up by: sent back as expectedToCredit; 0 while blocked',
    example: 14_000_000,
  })
  toCredit: number;

  @ApiProperty({
    type: EndingRowView,
    isArray: true,
    description: 'By prepayment; [] when none is touched',
  })
  rows: EndingRowView[];

  static orNull(
    ending: ProformaEndingReading | null,
    owner: string,
  ): EndingView | null {
    if (ending === null) return null;
    return {
      blockedBy: ending.blockedBy,
      released: exactRials(ending.released, owner),
      toCredit: exactRials(ending.toCredit, owner),
      rows: ending.rows.map((row) => ({
        obligationId: row.obligationId,
        title: row.title,
        released: exactRials(row.released, owner),
        toCredit: exactRials(row.toCredit, owner),
      })),
    };
  }
}

/** A link in force, as one of its two pro-formas' pages shows it: the other one. */
export class LinkView {
  @ApiProperty({ enum: [...LINK_KINDS], example: 'replacement' })
  kind: LinkKind;

  @ApiProperty({ description: 'The other pro-forma', example: 'in-memory-1' })
  reference: string;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'null when Nosa no longer holds the other pro-forma',
    example: '1405090801',
  })
  number: string | null;

  @ApiProperty({
    enum: [...PROFORMA_STATUS_NAMES],
    description: 'The other pro-forma’s',
    example: 'void',
  })
  status: ProformaStatusName;

  @ApiProperty({
    description:
      'The new pro-forma’s reference: its record holds the link, so link-removal goes to it',
    example: 'in-memory-2',
  })
  holder: string;

  @ApiProperty({
    description: 'The holder’s version, a link-removal’s expectedVersion',
    example: 1,
  })
  holderVersion: number;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'null for an add-on given none',
    example: 'تغییر سایز کابل',
  })
  reason: string | null;

  @ApiProperty({ description: 'The name as it stood', example: 'کریمی' })
  by: string;

  @ApiProperty({ format: 'date-time', example: '2026-12-22T06:30:00.000Z' })
  at: string;

  static of(link: ProformaLinkReading): LinkView {
    return {
      kind: link.kind,
      reference: link.reference,
      number: link.number,
      status: link.status,
      holder: link.holder,
      holderVersion: link.holderVersion,
      reason: link.reason,
      by: link.by,
      at: link.at.toISOString(),
    };
  }
}

/** A term offered to an add-on: a settlement term's own fields, what the user must still fill in `null`. */
export class ProposedTermView {
  @ApiProperty({ example: true })
  prepayment: boolean;

  @ApiProperty({ enum: [...AMOUNT_KINDS], example: 'fixed' })
  amountKind: AmountKind;

  @ApiProperty({
    type: Number,
    nullable: true,
    description:
      'Rials for a fixed amount, the whole percentage for a percentage, null for the remainder',
    example: 6_000_000,
  })
  amount: number | null;

  @ApiProperty({ enum: [...PAYMENT_METHODS], isArray: true, example: ['cash'] })
  methods: PaymentMethod[];

  @ApiProperty({ enum: [...DUE_BASES], example: 'after-approval' })
  dueBasis: DueBasis;

  @ApiProperty({
    type: String,
    format: 'date',
    nullable: true,
    description: 'Always null: a fixed date is left to the user',
    example: null,
  })
  dueDate: string | null;

  @ApiProperty({
    type: Number,
    nullable: true,
    description: 'null for a fixed date',
    example: 3,
  })
  dueDays: number | null;

  @ApiProperty({
    type: Number,
    nullable: true,
    description:
      'null when the term follows no delivery, or one this pro-forma’s schedule does not have',
    example: null,
  })
  deliveryNumber: number | null;

  static of(term: ProposedTerm, owner: string): ProposedTermView {
    const { amount, due } = term;
    return {
      prepayment: term.prepayment,
      amountKind: amount.kind,
      amount: proposedAmount(amount, owner),
      methods: [...term.methods],
      dueBasis: due.basis,
      dueDate: due.date,
      dueDays: due.days,
      deliveryNumber: due.deliveryNumber,
    };
  }
}

function proposedAmount(
  amount: ProposedTerm['amount'],
  owner: string,
): number | null {
  if (amount.kind === 'fixed') return exactRials(amount.rials, owner);
  return amount.kind === 'percentage' ? amount.percent : null;
}

export class TermsProposalView {
  @ApiProperty({
    description: 'The original pro-forma’s number',
    example: '1405090801',
  })
  fromNumber: string;

  @ApiProperty({ type: ProposedTermView, isArray: true })
  terms: ProposedTermView[];

  static orNull(
    proposal: TermsProposalReading | null,
    owner: string,
  ): TermsProposalView | null {
    if (proposal === null) return null;
    return {
      fromNumber: proposal.fromNumber,
      terms: proposal.terms.map((term) => ProposedTermView.of(term, owner)),
    };
  }
}

const ENDED_STATUSES = ['void', 'closed'] as const;
const REPLACEMENT_REFUSALS = ['already-replaced', 'circular'] as const;
const ADD_ON_REFUSALS = ['void', 'circular'] as const;

export class ReplacementOptionView {
  @ApiProperty({
    enum: [...ENDED_STATUSES],
    nullable: true,
    description:
      'The status a replacement would give it: closed when an invoice of it is converted; null when it is void or closed already',
    example: 'void',
  })
  endsAs: 'void' | 'closed' | null;

  @ApiProperty({
    type: EndingView,
    nullable: true,
    description: 'What that would do; null with endsAs',
  })
  ending: EndingView | null;

  @ApiProperty({
    enum: [...REPLACEMENT_REFUSALS],
    nullable: true,
    description: 'Why it cannot be replaced by this one',
    example: null,
  })
  refusal: 'already-replaced' | 'circular' | null;
}

export class AddOnOptionView {
  @ApiProperty({
    enum: [...ADD_ON_REFUSALS],
    nullable: true,
    description: 'Why this one cannot be an add-on of it',
    example: null,
  })
  refusal: 'void' | 'circular' | null;
}

/** A pro-forma this one may be linked to, and what stops either kind of link. */
export class LinkCandidateView {
  @ApiProperty({ example: 'in-memory-1' })
  reference: string;

  @ApiProperty({ example: '1405090801' })
  number: string;

  @ApiProperty({ format: 'date', example: '2026-11-29' })
  date: string;

  @ApiProperty({ description: 'In Rial', example: 100_000_000 })
  finalAmount: number;

  @ApiProperty({
    enum: [...PROFORMA_STATUS_NAMES],
    description: 'Sent back as expectedTargetStatus',
    example: 'approved',
  })
  status: ProformaStatusName;

  @ApiProperty({ type: ReplacementOptionView })
  replacement: ReplacementOptionView;

  @ApiProperty({ type: AddOnOptionView })
  addOn: AddOnOptionView;

  static of(candidate: LinkCandidate): LinkCandidateView {
    const { number, replacement } = candidate;
    const owner = `pro-forma ${number}`;
    return {
      reference: candidate.reference,
      number,
      date: candidate.date.asString(),
      finalAmount: exactRials(candidate.finalAmount, owner),
      status: candidate.status,
      replacement: {
        endsAs: replacement.endsAs,
        ending: EndingView.orNull(replacement.ending, owner),
        refusal: replacement.refusal,
      },
      addOn: { refusal: candidate.addOn.refusal },
    };
  }
}

export class LinkCandidatesView {
  @ApiProperty({
    type: LinkCandidateView,
    isArray: true,
    description: 'The same customer’s other pro-formas, newest first',
  })
  items: LinkCandidateView[];
}
