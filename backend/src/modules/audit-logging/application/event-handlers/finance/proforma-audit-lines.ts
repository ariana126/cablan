import {
  AuditChange,
  AuditSubject,
} from '@audit-logging/application/service/audit-log.repository';
import { ProformaApproved } from '@finance/domain/events/proforma-approved.event';
import { ProformaLinkRemoved } from '@finance/domain/events/proforma-link-removed.event';
import { ProformaLinked } from '@finance/domain/events/proforma-linked.event';
import { ProformaSnapshot } from '@finance/domain/events/proforma-snapshot';
import {
  ProformaStatusMoved,
  ProformaStatusName,
} from '@finance/domain/events/proforma-status-moved.event';
import { jalaliDateAndTime } from '@framework/domain';

/** The statuses in the reader's words, as the change lines store them. */
export const PROFORMA_STATUS_LABELS: Readonly<
  Record<ProformaStatusName, string>
> = {
  awaiting: 'در انتظار تأیید',
  approved: 'تأییدشده',
  void: 'باطل',
  closed: 'مختومه',
};

/**
 * A move's lines: `status` (before → after, in the reader's words), then an
 * approval's (`ProformaApproved`'s) `approvalDate` (`''` → the Jalali `yyyy/MM/dd`, Latin digits)
 * or every other move's `reason` (`''` → the reason), before it the
 * `linkedProforma` whose replacement made it, if one did (area 7b).
 */
export function proformaMoveChanges(event: ProformaStatusMoved): AuditChange[] {
  const status: AuditChange = {
    field: 'status',
    previousValue: PROFORMA_STATUS_LABELS[event.fromStatus],
    newValue: PROFORMA_STATUS_LABELS[event.toStatus],
  };
  // By the move, never by whether a date came along: only an approval
  // records its date; every other move — a reopen to approved included —
  // records its reason.
  if (event instanceof ProformaApproved && event.approvalDate !== null) {
    return [
      status,
      {
        field: 'approvalDate',
        previousValue: '',
        newValue: jalaliDayOf(event.approvalDate),
      },
    ];
  }
  return [
    status,
    ...(event.linkedProforma === null
      ? []
      : [linkedProformaLine(event.linkedProforma)]),
    { field: 'reason', previousValue: '', newValue: event.reason ?? '' },
  ];
}

/** A link made or removed (area 7b), on the new pro-forma: the old one, then the reason when one was given. */
export function proformaLinkChanges({
  linkedProforma,
  reason,
}: ProformaLinked | ProformaLinkRemoved): AuditChange[] {
  return [
    linkedProformaLine(linkedProforma),
    ...(reason === null
      ? []
      : [{ field: 'reason', previousValue: '', newValue: reason }]),
  ];
}

function linkedProformaLine(proforma: ProformaSnapshot): AuditChange {
  return {
    field: 'linkedProforma',
    previousValue: '',
    newValue: proformaText(proforma),
  };
}

/** A pro-forma's number, or its reference when the sales data no longer holds it. */
export function proformaText({ reference, number }: ProformaSnapshot): string {
  return number ?? reference;
}

/** `<number> — <customer name>`, or the number alone for an unknown customer; the reference for a number the sales data no longer has. */
export function proformaSubject(event: {
  readonly reference: string;
  readonly number: string | null;
  readonly customerName: string | null;
}): AuditSubject {
  const number = proformaText(event);
  return {
    field: 'proforma',
    value:
      event.customerName === null
        ? number
        : `${number} — ${event.customerName}`,
  };
}

/** An ISO calendar date as its Jalali day — read at UTC noon, in UTC. */
export function jalaliDayOf(isoDate: string): string {
  return jalaliDateAndTime(new Date(`${isoDate}T12:00:00.000Z`), 'UTC').date;
}
