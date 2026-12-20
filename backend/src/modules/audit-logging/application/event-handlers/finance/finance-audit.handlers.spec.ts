import {
  AuditAction,
  AuditRecordType,
} from '@audit-logging/application/service/audit-log.repository';
import { AuditLogProjector } from '@audit-logging/application/service/audit-log-projector.service';
import { ProformaApproved } from '@finance/domain/events/proforma-approved.event';
import { ProformaClosed } from '@finance/domain/events/proforma-closed.event';
import { ProformaReopened } from '@finance/domain/events/proforma-reopened.event';
import { ProformaSteppedBack } from '@finance/domain/events/proforma-stepped-back.event';
import { ProformaVoided } from '@finance/domain/events/proforma-voided.event';

import { ProformaApprovedAuditHandler } from './proforma-approved.handler';
import { ProformaClosedAuditHandler } from './proforma-closed.handler';
import { ProformaReopenedAuditHandler } from './proforma-reopened.handler';
import { ProformaSteppedBackAuditHandler } from './proforma-stepped-back.handler';
import { ProformaVoidedAuditHandler } from './proforma-voided.handler';

function fakeProjector() {
  return { project: jest.fn().mockResolvedValue() };
}

const SUBJECT = {
  field: 'proforma',
  value: '1405091401 — بازرگانی آرین سیم',
};

describe('finance audit handlers', () => {
  it('projects an approval as a Proforma Approved entry: the status, then the approval date in Jalali', async () => {
    const projector = fakeProjector();
    const sut = new ProformaApprovedAuditHandler(
      projector as unknown as AuditLogProjector,
    );

    await sut.handle(
      new ProformaApproved(
        'ref-1',
        '1405091401',
        'بازرگانی آرین سیم',
        'awaiting',
        'approved',
        null,
        '2026-12-18',
      ),
    );

    expect(projector.project).toHaveBeenCalledWith(
      AuditRecordType.Proforma,
      'ref-1',
      AuditAction.Approved,
      [
        {
          field: 'status',
          previousValue: 'در انتظار تأیید',
          newValue: 'تأییدشده',
        },
        { field: 'approvalDate', previousValue: '', newValue: '1405/09/27' },
      ],
      SUBJECT,
    );
  });

  it.each([
    [
      'a step back',
      ProformaSteppedBack,
      ProformaSteppedBackAuditHandler,
      AuditAction.ReturnedToPending,
      'approved',
      'awaiting',
      'تأییدشده',
      'در انتظار تأیید',
    ],
    [
      'a void',
      ProformaVoided,
      ProformaVoidedAuditHandler,
      AuditAction.Voided,
      'approved',
      'void',
      'تأییدشده',
      'باطل',
    ],
    [
      'a close',
      ProformaClosed,
      ProformaClosedAuditHandler,
      AuditAction.Closed,
      'approved',
      'closed',
      'تأییدشده',
      'مختومه',
    ],
    [
      'a reopen',
      ProformaReopened,
      ProformaReopenedAuditHandler,
      AuditAction.Reopened,
      'closed',
      'approved',
      'مختومه',
      'تأییدشده',
    ],
  ] as const)(
    'projects %s with its status and reason lines',
    async (
      _move,
      Event,
      Handler,
      action,
      fromStatus,
      toStatus,
      fromLabel,
      toLabel,
    ) => {
      const projector = fakeProjector();
      const sut = new Handler(projector as unknown as AuditLogProjector);

      await sut.handle(
        new Event(
          'ref-1',
          '1405091401',
          'بازرگانی آرین سیم',
          fromStatus,
          toStatus,
          'مشتری انصراف داد',
          null,
        ),
      );

      expect(projector.project).toHaveBeenCalledWith(
        AuditRecordType.Proforma,
        'ref-1',
        action,
        [
          { field: 'status', previousValue: fromLabel, newValue: toLabel },
          {
            field: 'reason',
            previousValue: '',
            newValue: 'مشتری انصراف داد',
          },
        ],
        SUBJECT,
      );
    },
  );

  it('names the pro-forma by its number alone when its customer is unknown', async () => {
    const projector = fakeProjector();
    const sut = new ProformaVoidedAuditHandler(
      projector as unknown as AuditLogProjector,
    );

    await sut.handle(
      new ProformaVoided(
        'ref-1',
        '1405091401',
        null,
        'awaiting',
        'void',
        'دلیل',
        null,
      ),
    );

    expect(projector.project).toHaveBeenCalledWith(
      AuditRecordType.Proforma,
      'ref-1',
      AuditAction.Voided,
      expect.any(Array),
      { field: 'proforma', value: '1405091401' },
    );
  });

  it.each([
    [
      'a reopen to approved',
      ProformaReopened,
      ProformaReopenedAuditHandler,
      AuditAction.Reopened,
      'closed',
      'approved',
      'مختومه',
      'تأییدشده',
    ],
    [
      'a void of an approved one',
      ProformaVoided,
      ProformaVoidedAuditHandler,
      AuditAction.Voided,
      'approved',
      'void',
      'تأییدشده',
      'باطل',
    ],
  ] as const)(
    'gives %s its reason line, not an approval date, even when its event carries one',
    async (
      _move,
      Event,
      Handler,
      action,
      fromStatus,
      toStatus,
      fromLabel,
      toLabel,
    ) => {
      const projector = fakeProjector();
      const sut = new Handler(projector as unknown as AuditLogProjector);

      await sut.handle(
        new Event(
          'ref-1',
          '1405091401',
          'بازرگانی آرین سیم',
          fromStatus,
          toStatus,
          'مشتری انصراف داد',
          '2026-12-18',
        ),
      );

      expect(projector.project).toHaveBeenCalledWith(
        AuditRecordType.Proforma,
        'ref-1',
        action,
        [
          { field: 'status', previousValue: fromLabel, newValue: toLabel },
          {
            field: 'reason',
            previousValue: '',
            newValue: 'مشتری انصراف داد',
          },
        ],
        SUBJECT,
      );
    },
  );
});
