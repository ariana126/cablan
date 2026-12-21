import {
  AuditAction,
  AuditRecordType,
} from '@audit-logging/application/service/audit-log.repository';
import { AuditLogProjector } from '@audit-logging/application/service/audit-log-projector.service';
import { ConversionUndone } from '@finance/domain/events/conversion-undone.event';
import { InvoiceConverted } from '@finance/domain/events/invoice-converted.event';

import { ConversionUndoneAuditHandler } from './conversion-undone.handler';
import { InvoiceConvertedAuditHandler } from './invoice-converted.handler';

function fakeProjector() {
  return { project: jest.fn().mockResolvedValue() };
}

const SUBJECT = { field: 'proforma', value: '1405090801 — الکتریک پارس' };

function converted(
  overrides: Partial<{
    surplus: string;
    reason: string | null;
    firm: InvoiceConverted['firm'];
    shrinks: InvoiceConverted['shrinks'];
  }> = {},
): InvoiceConverted {
  return new InvoiceConverted(
    'ref-1',
    '1405090801',
    'الکتریک پارس',
    'inv-1405100101',
    '1405100101',
    '10000000',
    '3000000',
    overrides.surplus ?? '0',
    overrides.reason === undefined ? null : overrides.reason,
    overrides.firm ?? [
      { title: 'قسط 1', amount: '4900000', dueDate: '2027-01-22' },
      { title: 'قسط 2', amount: '2100000', dueDate: '2027-02-21' },
    ],
    overrides.shrinks ?? [
      {
        title: 'قسط 1',
        from: '35000000',
        to: '30100000',
        remainderDueDate: '2027-01-25',
      },
      {
        title: 'قسط 2',
        from: '35000000',
        to: '32900000',
        remainderDueDate: '2027-02-24',
      },
    ],
  );
}

describe('conversion audit handlers', () => {
  it('projects a conversion as a Proforma InvoiceConverted entry: invoice, amounts, firm obligations and shrinks, no surplus or reason when none', async () => {
    const projector = fakeProjector();
    const sut = new InvoiceConvertedAuditHandler(
      projector as unknown as AuditLogProjector,
    );

    await sut.handle(converted());

    expect(projector.project).toHaveBeenCalledWith(
      AuditRecordType.Proforma,
      'ref-1',
      AuditAction.InvoiceConverted,
      [
        { field: 'invoice', previousValue: '', newValue: '1405100101' },
        { field: 'invoiceAmount', previousValue: '', newValue: '10,000,000' },
        { field: 'prepaymentShare', previousValue: '', newValue: '3,000,000' },
        {
          field: 'firmObligations',
          previousValue: '',
          newValue:
            'قسط 1: 4,900,000، 1405/11/02؛ قسط 2: 2,100,000، 1405/12/02',
        },
        {
          field: 'forecastShrinks',
          previousValue: '',
          newValue:
            'قسط 1: 35,000,000 → 30,100,000، 1405/11/05؛ قسط 2: 35,000,000 → 32,900,000، 1405/12/05',
        },
      ],
      SUBJECT,
    );
  });

  it('adds the surplus when above zero and the reason when given', async () => {
    const projector = fakeProjector();
    const sut = new InvoiceConvertedAuditHandler(
      projector as unknown as AuditLogProjector,
    );

    await sut.handle(
      converted({ surplus: '1500000', reason: 'توافق با مشتری' }),
    );

    const changes = (projector.project.mock.calls[0] as unknown[])[3];
    expect(changes).toEqual(
      expect.arrayContaining([
        { field: 'surplus', previousValue: '', newValue: '1,500,000' },
        { field: 'reason', previousValue: '', newValue: 'توافق با مشتری' },
      ]),
    );
    expect((changes as { field: string }[]).map((each) => each.field)).toEqual([
      'invoice',
      'invoiceAmount',
      'prepaymentShare',
      'firmObligations',
      'forecastShrinks',
      'surplus',
      'reason',
    ]);
  });

  it('leaves out the shrink line when the conversion shrank no forecast', async () => {
    const projector = fakeProjector();
    const sut = new InvoiceConvertedAuditHandler(
      projector as unknown as AuditLogProjector,
    );

    await sut.handle(converted({ shrinks: [], surplus: '7000000' }));

    const changes = (projector.project.mock.calls[0] as unknown[])[3] as {
      field: string;
    }[];
    expect(changes.map((each) => each.field)).not.toContain('forecastShrinks');
  });

  it('projects an undo as a Proforma ConversionUndone entry with the invoice and the reason', async () => {
    const projector = fakeProjector();
    const sut = new ConversionUndoneAuditHandler(
      projector as unknown as AuditLogProjector,
    );

    await sut.handle(
      new ConversionUndone(
        'ref-1',
        '1405090801',
        'الکتریک پارس',
        'inv-1405100101',
        '1405100101',
        'اشتباه در تبدیل',
      ),
    );

    expect(projector.project).toHaveBeenCalledWith(
      AuditRecordType.Proforma,
      'ref-1',
      AuditAction.ConversionUndone,
      [
        { field: 'invoice', previousValue: '', newValue: '1405100101' },
        { field: 'reason', previousValue: '', newValue: 'اشتباه در تبدیل' },
      ],
      SUBJECT,
    );
  });

  it('names the invoice by its reference when the sales data no longer holds it', async () => {
    const projector = fakeProjector();
    const sut = new ConversionUndoneAuditHandler(
      projector as unknown as AuditLogProjector,
    );

    await sut.handle(
      new ConversionUndone(
        'ref-1',
        '1405090801',
        null,
        'inv-1405100101',
        null,
        'فاکتور حذف شد',
      ),
    );

    expect(projector.project).toHaveBeenCalledWith(
      AuditRecordType.Proforma,
      'ref-1',
      AuditAction.ConversionUndone,
      [
        { field: 'invoice', previousValue: '', newValue: 'inv-1405100101' },
        { field: 'reason', previousValue: '', newValue: 'فاکتور حذف شد' },
      ],
      { field: 'proforma', value: '1405090801' },
    );
  });
});
