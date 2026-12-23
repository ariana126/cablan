import { CalendarDate } from '@finance/domain/value/calendar-date.vo';
import { EndingBlocker } from '@finance/domain/value/proforma-ending';
import { LinkKind } from '@finance/domain/value/proforma-link';
import { ProformaStatusName } from '@finance/domain/value/proforma-status-name';
import { ProposedTerm } from '@finance/domain/value/terms-proposal';

/** What voiding or closing a pro-forma now would do (area 7b), in Rial: no row and nothing in total while blocked. */
export interface ProformaEndingReading {
  readonly blockedBy: EndingBlocker | null;
  /** No longer owed. */
  readonly released: bigint;
  /** What the customer's credit goes up by. */
  readonly toCredit: bigint;
  readonly rows: readonly {
    readonly obligationId: string;
    readonly title: string;
    readonly released: bigint;
    readonly toCredit: bigint;
  }[];
}

/** A link in force as one of its two pro-formas' pages shows it: the other one, and what a removal names. */
export interface ProformaLinkReading {
  readonly kind: LinkKind;
  /** The other pro-forma. */
  readonly reference: string;
  /** `null` when the sales data no longer holds it. */
  readonly number: string | null;
  readonly status: ProformaStatusName;
  /** The new pro-forma's, whose record holds the link, and its version. */
  readonly holder: string;
  readonly holderVersion: number;
  readonly reason: string | null;
  /** The name as it stood. */
  readonly by: string;
  readonly at: Date;
}

/** The terms offered to an add-on that has none, from its original's (design §5.5). */
export interface TermsProposalReading {
  readonly fromNumber: string;
  readonly terms: readonly ProposedTerm[];
}

/** One pro-forma another may be linked to, and what stops either kind of link. */
export interface LinkCandidate {
  readonly reference: string;
  readonly number: string;
  readonly date: CalendarDate;
  readonly finalAmount: bigint;
  readonly status: ProformaStatusName;
  readonly replacement: {
    /** How a replacement would end it, and what that does; both `null` when it is void or closed already. */
    readonly endsAs: 'void' | 'closed' | null;
    readonly ending: ProformaEndingReading | null;
    readonly refusal: 'already-replaced' | 'circular' | null;
  };
  readonly addOn: { readonly refusal: 'void' | 'circular' | null };
}
