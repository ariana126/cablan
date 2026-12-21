import {
  AuditChange,
  AuditSubject,
} from '@audit-logging/application/service/audit-log.repository';
import { ProformaApproved } from '@finance/domain/events/proforma-approved.event';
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
 * or every other move's `reason` (`''` → the reason).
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
    { field: 'reason', previousValue: '', newValue: event.reason ?? '' },
  ];
}

/** `<number> — <customer name>`, or the number alone for an unknown customer. */
export function proformaSubject(event: {
  readonly number: string;
  readonly customerName: string | null;
}): AuditSubject {
  return {
    field: 'proforma',
    value:
      event.customerName === null
        ? event.number
        : `${event.number} — ${event.customerName}`,
  };
}

/** An ISO calendar date as its Jalali day — read at UTC noon, in UTC. */
export function jalaliDayOf(isoDate: string): string {
  return jalaliDateAndTime(new Date(`${isoDate}T12:00:00.000Z`), 'UTC').date;
}
