import {
  AuditAction,
  AuditRecordType,
} from '@audit-logging/application/service/audit-log.repository';
import { AuditLogProjector } from '@audit-logging/application/service/audit-log-projector.service';
import { ProformaClosed } from '@finance/domain/events/proforma-closed.event';
import { ProformaLinkRemoved } from '@finance/domain/events/proforma-link-removed.event';
import { ProformaLinked } from '@finance/domain/events/proforma-linked.event';
import { ProformaMoneyFreed } from '@finance/domain/events/proforma-money-freed.event';
import { ProformaVoided } from '@finance/domain/events/proforma-voided.event';
import { ReleaseUndone } from '@finance/domain/events/release-undone.event';

import { ProformaClosedAuditHandler } from './proforma-closed.handler';
import { ProformaLinkRemovedAuditHandler } from './proforma-link-removed.handler';
import { ProformaLinkedAuditHandler } from './proforma-linked.handler';
import { ProformaMoneyFreedAuditHandler } from './proforma-money-freed.handler';
import { ProformaVoidedAuditHandler } from './proforma-voided.handler';
import { ReleaseUndoneAuditHandler } from './release-undone.handler';

// Finance area 7b: 1405100501 replaces, or adds to, 1405090801.
const NAME = 'الکتریک پارس';
const REASON = 'تغییر سایز کابل';
const OLD = { reference: 'ref-1', number: '1405090801' };
const NEW = { reference: 'ref-2', number: '1405100501' };
const added = (field: string, newValue: string) => ({
  field,
  previousValue: '',
  newValue,
});

const fields = (entry: unknown[]) =>
  (entry[3] as { field: string }[]).map(({ field }) => field);

async function projected<E>(
  Handler: new (projector: AuditLogProjector) => {
    handle(event: E): Promise<void>;
  },
  event: E,
) {
  const project = jest.fn().mockResolvedValue();
  await new Handler({ project } as unknown as AuditLogProjector).handle(event);
  return project.mock.calls[0] as unknown[];
}

describe('the audit entries of changes of agreement', () => {
  it.each([
    ['replacement', AuditAction.LinkedAsReplacement],
    ['add-on', AuditAction.LinkedAsAddOn],
  ] as const)('projects a %s on the new pro-forma', async (kind, action) => {
    expect(
      await projected(
        ProformaLinkedAuditHandler,
        new ProformaLinked('ref-2', NEW.number, NAME, kind, OLD, REASON),
      ),
    ).toEqual([
      AuditRecordType.Proforma,
      'ref-2',
      action,
      [added('linkedProforma', '1405090801'), added('reason', REASON)],
      { field: 'proforma', value: '1405100501 — الکتریک پارس' },
    ]);
  });

  it('leaves the reason out of an add-on given none', async () => {
    const entry = await projected(
      ProformaLinkedAuditHandler,
      new ProformaLinked('ref-2', NEW.number, NAME, 'add-on', OLD, null),
    );

    expect(entry[3]).toEqual([added('linkedProforma', '1405090801')]);
  });

  it('projects a removal, naming by reference what the sales data no longer holds', async () => {
    expect(
      await projected(
        ProformaLinkRemovedAuditHandler,
        new ProformaLinkRemoved(
          'ref-2',
          null,
          null,
          'replacement',
          { reference: 'ref-1', number: null },
          REASON,
        ),
      ),
    ).toEqual([
      AuditRecordType.Proforma,
      'ref-2',
      AuditAction.LinkRemoved,
      [added('linkedProforma', 'ref-1'), added('reason', REASON)],
      { field: 'proforma', value: 'ref-2' },
    ]);
  });

  it.each([
    [ProformaVoided, ProformaVoidedAuditHandler, 'void', 'باطل'],
    [ProformaClosed, ProformaClosedAuditHandler, 'closed', 'مختومه'],
  ] as const)(
    'names the replacement that ended the old one (%p)',
    async (Event, Handler, toStatus, label) => {
      const entry = await projected(
        Handler,
        new Event(
          'ref-1',
          OLD.number,
          NAME,
          'approved',
          toStatus,
          REASON,
          null,
          NEW,
        ),
      );

      expect(entry[3]).toEqual([
        { field: 'status', previousValue: 'تأییدشده', newValue: label },
        added('linkedProforma', '1405100501'),
        added('reason', REASON),
      ]);
    },
  );

  it('projects what a void or a close freed and released on the customer’s account', async () => {
    expect(
      await projected(
        ProformaMoneyFreedAuditHandler,
        new ProformaMoneyFreed(
          '02/1/002',
          NAME,
          REASON,
          OLD,
          '14000000',
          '24000000',
        ),
      ),
    ).toEqual([
      AuditRecordType.CustomerAccount,
      '02/1/002',
      AuditAction.ProformaMoneyFreed,
      [
        added('proforma', '1405090801'),
        added('credit', '14,000,000'),
        added('released', '24,000,000'),
        added('reason', REASON),
      ],
      { field: 'customerAccount', value: 'الکتریک پارس (02/1/002)' },
    ]);
  });

  it('leaves out what was not freed, or not released', async () => {
    const [voided, unpaid] = await Promise.all(
      [
        ['20000000', null],
        [null, '30000000'],
      ].map(([credit, released]) =>
        projected(
          ProformaMoneyFreedAuditHandler,
          new ProformaMoneyFreed(
            '02/1/002',
            NAME,
            REASON,
            OLD,
            credit,
            released,
          ),
        ),
      ),
    );

    expect(fields(voided)).toEqual(['proforma', 'credit', 'reason']);
    expect(fields(unpaid)).toEqual(['proforma', 'released', 'reason']);
  });

  it('projects a release undone by a reopening', async () => {
    expect(
      await projected(
        ReleaseUndoneAuditHandler,
        new ReleaseUndone('02/1/002', null, REASON, OLD, '24000000'),
      ),
    ).toEqual([
      AuditRecordType.CustomerAccount,
      '02/1/002',
      AuditAction.ReleaseUndone,
      [
        added('proforma', '1405090801'),
        added('released', '24,000,000'),
        added('reason', REASON),
      ],
      { field: 'customerAccount', value: '02/1/002' },
    ]);
  });
});
