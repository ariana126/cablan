import {
  AuditAction,
  AuditRecordType,
} from '@audit-logging/application/service/audit-log.repository';
import { AuditLogProjector } from '@audit-logging/application/service/audit-log-projector.service';
import { recordTypesHiddenFrom } from '@audit-logging/application/service/audit-visibility';
import { InvoiceTermsChanged } from '@finance/domain/events/invoice-terms-changed.event';
import { InvoiceTermsRegistered } from '@finance/domain/events/invoice-terms-registered.event';
import { InvoiceTermsRemoved } from '@finance/domain/events/invoice-terms-removed.event';
import { SettlementTermSnapshot } from '@finance/domain/events/settlement-snapshots';
import { Role } from '@framework/domain';

import { InvoiceTermsChangedAuditHandler } from './invoice-terms-changed.handler';
import { InvoiceTermsRegisteredAuditHandler } from './invoice-terms-registered.handler';
import { InvoiceTermsRemovedAuditHandler } from './invoice-terms-removed.handler';

const WHOLE: SettlementTermSnapshot = {
  title: 'قسط 1',
  prepayment: false,
  amountKind: 'remainder',
  amount: null,
  methods: ['cash'],
  dueBasis: 'after-invoice',
  dueDate: null,
  dueDays: 0,
  deliveryNumber: null,
};
const HALVES: SettlementTermSnapshot[] = [
  { ...WHOLE, amountKind: 'fixed', amount: '20000000' },
  {
    ...WHOLE,
    title: 'قسط 2',
    methods: ['cheque'],
    dueBasis: 'date',
    dueDate: '2027-02-22',
    dueDays: null,
  },
];
const WHOLE_LINE = 'قسط 1: الباقی، نقد/واریز، 0 روز پس از فاکتور';
const HALVES_LINE =
  'قسط 1: 20,000,000 ریال، نقد/واریز، 0 روز پس از فاکتور؛ قسط 2: الباقی، چک، 1405/12/03';

async function projected<E>(
  Handler: new (projector: AuditLogProjector) => {
    handle(event: E): Promise<void>;
  },
  event: E,
) {
  const projector = { project: jest.fn().mockResolvedValue() };
  await new Handler(projector as unknown as AuditLogProjector).handle(event);
  return projector.project.mock.calls[0] as unknown[];
}

describe('invoice audit handlers (finance area 3b)', () => {
  it('projects the first terms, without a reason line when none was given', async () => {
    expect(
      await projected(
        InvoiceTermsRegisteredAuditHandler,
        new InvoiceTermsRegistered(
          'inv-10800',
          '10800',
          'پناهنده',
          null,
          null,
          [WHOLE],
        ),
      ),
    ).toEqual([
      AuditRecordType.SalesInvoice,
      'inv-10800',
      AuditAction.InvoiceTermsRegistered,
      [{ field: 'settlementTerms', previousValue: '', newValue: WHOLE_LINE }],
      { field: 'salesInvoice', value: 'فاکتور 10800' },
    ]);
  });

  it('projects a change before and after, with its reason', async () => {
    expect(
      await projected(
        InvoiceTermsChangedAuditHandler,
        new InvoiceTermsChanged(
          'inv-10800',
          '10800',
          null,
          'توافق جدید',
          [WHOLE],
          HALVES,
        ),
      ),
    ).toEqual([
      AuditRecordType.SalesInvoice,
      'inv-10800',
      AuditAction.InvoiceTermsChanged,
      [
        {
          field: 'settlementTerms',
          previousValue: WHOLE_LINE,
          newValue: HALVES_LINE,
        },
        { field: 'reason', previousValue: '', newValue: 'توافق جدید' },
      ],
      { field: 'salesInvoice', value: 'فاکتور 10800' },
    ]);
  });

  it('projects a removal with its reason, an invoice gone from the sales data by its reference', async () => {
    expect(
      await projected(
        InvoiceTermsRemovedAuditHandler,
        new InvoiceTermsRemoved('inv-10800', null, null, 'اشتباه ثبت شد'),
      ),
    ).toEqual([
      AuditRecordType.SalesInvoice,
      'inv-10800',
      AuditAction.InvoiceTermsRemoved,
      [{ field: 'reason', previousValue: '', newValue: 'اشتباه ثبت شد' }],
      { field: 'salesInvoice', value: 'فاکتور inv-10800' },
    ]);
  });

  it('is seen by the System Admin only', () => {
    expect(recordTypesHiddenFrom(Role.SystemAdmin)).toEqual([]);
    expect(recordTypesHiddenFrom(Role.FactoryManager)).toContain(
      AuditRecordType.SalesInvoice,
    );
  });
});
