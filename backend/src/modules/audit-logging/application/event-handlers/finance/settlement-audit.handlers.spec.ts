import {
  AuditAction,
  AuditRecordType,
} from '@audit-logging/application/service/audit-log.repository';
import { AuditLogProjector } from '@audit-logging/application/service/audit-log-projector.service';
import { ProformaDeliveriesChanged } from '@finance/domain/events/proforma-deliveries-changed.event';
import { ProformaDeliveriesRegistered } from '@finance/domain/events/proforma-deliveries-registered.event';
import { ProformaTermsChanged } from '@finance/domain/events/proforma-terms-changed.event';
import { ProformaTermsRegistered } from '@finance/domain/events/proforma-terms-registered.event';
import { SettlementTermSnapshot } from '@finance/domain/events/settlement-snapshots';

import { ProformaDeliveriesChangedAuditHandler } from './proforma-deliveries-changed.handler';
import { ProformaDeliveriesRegisteredAuditHandler } from './proforma-deliveries-registered.handler';
import { ProformaTermsChangedAuditHandler } from './proforma-terms-changed.handler';
import { ProformaTermsRegisteredAuditHandler } from './proforma-terms-registered.handler';

function fakeProjector() {
  return { project: jest.fn().mockResolvedValue() };
}

const SUBJECT = { field: 'proforma', value: '1405090801 — الکتریک پارس' };

const PREPAYMENT_30: SettlementTermSnapshot = {
  title: 'پیش‌پرداخت',
  prepayment: true,
  amountKind: 'percentage',
  amount: '30',
  methods: ['cash'],
  dueBasis: 'after-approval',
  dueDate: null,
  dueDays: 3,
  deliveryNumber: null,
};
const REST_AFTER_INVOICE_1: SettlementTermSnapshot = {
  title: 'قسط 1',
  prepayment: false,
  amountKind: 'remainder',
  amount: null,
  methods: ['cheque'],
  dueBasis: 'after-invoice',
  dueDate: null,
  dueDays: 30,
  deliveryNumber: 1,
};
const FIXED_ON_A_DATE: SettlementTermSnapshot = {
  title: 'قسط 2',
  prepayment: false,
  amountKind: 'fixed',
  amount: '50000000',
  methods: ['credit', 'goods'],
  dueBasis: 'date',
  dueDate: '2026-12-11',
  dueDays: null,
  deliveryNumber: null,
};
const AFTER_DELIVERY_2: SettlementTermSnapshot = {
  ...REST_AFTER_INVOICE_1,
  dueBasis: 'after-delivery',
  dueDays: 15,
  deliveryNumber: 2,
};

describe('settlement audit handlers', () => {
  it('projects first terms as a Proforma TermsRegistered entry, one term after another, no reason while awaiting', async () => {
    const projector = fakeProjector();
    const sut = new ProformaTermsRegisteredAuditHandler(
      projector as unknown as AuditLogProjector,
    );

    await sut.handle(
      new ProformaTermsRegistered(
        'ref-1',
        '1405090801',
        'الکتریک پارس',
        'awaiting',
        null,
        null,
        [PREPAYMENT_30, REST_AFTER_INVOICE_1],
      ),
    );

    expect(projector.project).toHaveBeenCalledWith(
      AuditRecordType.Proforma,
      'ref-1',
      AuditAction.TermsRegistered,
      [
        {
          field: 'settlementTerms',
          previousValue: '',
          newValue:
            'پیش‌پرداخت: 30 درصد، نقد/واریز، 3 روز پس از تأیید؛ قسط 1: الباقی، چک، 30 روز پس از فاکتور تحویل 1',
        },
      ],
      SUBJECT,
    );
  });

  it('projects changed terms with the terms before and after and the reason', async () => {
    const projector = fakeProjector();
    const sut = new ProformaTermsChangedAuditHandler(
      projector as unknown as AuditLogProjector,
    );

    await sut.handle(
      new ProformaTermsChanged(
        'ref-1',
        '1405090801',
        'الکتریک پارس',
        'approved',
        'توافق جدید',
        [PREPAYMENT_30],
        [FIXED_ON_A_DATE, AFTER_DELIVERY_2],
      ),
    );

    expect(projector.project).toHaveBeenCalledWith(
      AuditRecordType.Proforma,
      'ref-1',
      AuditAction.TermsChanged,
      [
        {
          field: 'settlementTerms',
          previousValue: 'پیش‌پرداخت: 30 درصد، نقد/واریز، 3 روز پس از تأیید',
          newValue:
            'قسط 2: 50,000,000 ریال، اعتبار حساب مشتری، تسویه کالایی، 1405/09/20؛ قسط 1: الباقی، چک، 15 روز پس از تحویل 2',
        },
        { field: 'reason', previousValue: '', newValue: 'توافق جدید' },
      ],
      SUBJECT,
    );
  });

  it('projects a first schedule as DeliveriesRegistered, an undated delivery «نامشخص»', async () => {
    const projector = fakeProjector();
    const sut = new ProformaDeliveriesRegisteredAuditHandler(
      projector as unknown as AuditLogProjector,
    );

    await sut.handle(
      new ProformaDeliveriesRegistered(
        'ref-1',
        '1405090801',
        null,
        'awaiting',
        null,
        [],
        [
          { number: 1, date: '2026-12-26', note: 'مرحله اول' },
          { number: 2, date: null, note: null },
        ],
      ),
    );

    expect(projector.project).toHaveBeenCalledWith(
      AuditRecordType.Proforma,
      'ref-1',
      AuditAction.DeliveriesRegistered,
      [
        {
          field: 'deliveries',
          previousValue: '',
          newValue: 'تحویل 1: 1405/10/05 (مرحله اول)؛ تحویل 2: نامشخص',
        },
      ],
      { field: 'proforma', value: '1405090801' },
    );
  });

  it('projects a changed schedule as DeliveriesChanged, emptied to nothing, with the reason', async () => {
    const projector = fakeProjector();
    const sut = new ProformaDeliveriesChangedAuditHandler(
      projector as unknown as AuditLogProjector,
    );

    await sut.handle(
      new ProformaDeliveriesChanged(
        'ref-1',
        '1405090801',
        'الکتریک پارس',
        'approved',
        'لغو تحویل',
        [{ number: 1, date: null, note: null }],
        [],
      ),
    );

    expect(projector.project).toHaveBeenCalledWith(
      AuditRecordType.Proforma,
      'ref-1',
      AuditAction.DeliveriesChanged,
      [
        { field: 'deliveries', previousValue: 'تحویل 1: نامشخص', newValue: '' },
        { field: 'reason', previousValue: '', newValue: 'لغو تحویل' },
      ],
      SUBJECT,
    );
  });
});
