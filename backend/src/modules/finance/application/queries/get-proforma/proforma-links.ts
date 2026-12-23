import { ProformaLinkRow } from '@finance/application/service/proforma-link.reader';
import { ProformaStatusRow } from '@finance/application/service/proforma-status.reader';
import { ProformaStatus } from '@finance/domain/proforma-status.aggregate';
import { ProformaSummary } from '@finance/domain/value/proforma-summary';
import { proposeAddOnTerms } from '@finance/domain/value/terms-proposal';

import {
  ProformaLinkReading,
  TermsProposalReading,
} from '../proforma-link.read-model';

/** What names a link's other pro-forma: the sales data's pro-formas and every record, both read only when there is a link. */
export interface OtherProformas {
  readonly proformas: readonly ProformaSummary[];
  readonly records: readonly ProformaStatusRow[];
}

/** The record's own link in force, as its page shows it. */
export function ownLinkOf(
  record: ProformaStatus,
  others: OtherProformas,
): ProformaLinkReading | null {
  const link = record.link();
  return link === null
    ? null
    : readingOf(
        { holder: record.reference(), holderVersion: record.version(), link },
        link.targetReference,
        others,
      );
}

/** The links pointing at a pro-forma, as its page shows them: the replacement first, then the add-ons by number, those with none last. */
export function linksFrom(
  rows: readonly ProformaLinkRow[],
  others: OtherProformas,
): ProformaLinkReading[] {
  return rows
    .map((row) => readingOf(row, row.holder, others))
    .toSorted((left, right) => {
      if (left.kind !== right.kind) return left.kind === 'replacement' ? -1 : 1;
      if (left.number === null || right.number === null) {
        return Number(left.number === null) - Number(right.number === null);
      }
      return left.number.localeCompare(right.number, 'en', { numeric: true });
    });
}

/** The original's terms offered to an add-on (design §5.5): one with no terms yet that may still get some, whose original the sales data holds and has terms that fit it. */
export function termsProposalFor(
  record: ProformaStatus,
  proforma: ProformaSummary,
  { proformas, records }: OtherProformas,
): TermsProposalReading | null {
  const link = record.link();
  const open = record.status() === 'awaiting' || record.status() === 'approved';
  if (link?.kind !== 'add-on' || !open || record.settlementTerms() !== null) {
    return null;
  }
  const original = proformas.find(
    ({ reference }) => reference === link.targetReference,
  );
  const terms = records.find(
    ({ reference }) => reference === link.targetReference,
  )?.terms;
  if (!original || !terms) return null;
  const proposed = proposeAddOnTerms(
    { terms, finalAmount: original.finalAmount },
    { finalAmount: proforma.finalAmount, deliveries: record.deliveries() },
  );
  return proposed === null
    ? null
    : { fromNumber: original.number, terms: proposed };
}

function readingOf(
  { holder, holderVersion, link }: ProformaLinkRow,
  other: string,
  { proformas, records }: OtherProformas,
): ProformaLinkReading {
  return {
    kind: link.kind,
    reference: other,
    number:
      proformas.find(({ reference }) => reference === other)?.number ?? null,
    status:
      records.find(({ reference }) => reference === other)?.status ??
      'awaiting',
    holder,
    holderVersion,
    reason: link.reason,
    by: link.by.name,
    at: link.at,
  };
}
