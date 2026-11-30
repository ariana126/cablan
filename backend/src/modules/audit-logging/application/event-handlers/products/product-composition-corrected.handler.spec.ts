import { EventHandlers } from '@audit-logging/application/event-handlers';
import {
  AuditAction,
  AuditRecordType,
} from '@audit-logging/application/service/audit-log.repository';
import { AuditLogProjector } from '@audit-logging/application/service/audit-log-projector.service';
import { ProductCompositionCorrected } from '@products/domain/events/product-composition-corrected.event';

import { ProductCompositionCorrectedAuditHandler } from './product-composition-corrected.handler';

function fakeProjector() {
  return { project: jest.fn().mockResolvedValue() };
}

const previous = [
  { name: 'مغزی', materials: [{ name: 'مسی' }] },
  { name: 'روکش', materials: [{ name: 'PVC' }] },
];
const current = [
  { name: 'مغزی', materials: [{ name: 'آلومینیوم' }] },
  { name: 'روکش', materials: [{ name: 'PVC' }] },
];

function makeSut() {
  const projector = fakeProjector();
  const sut = new ProductCompositionCorrectedAuditHandler(
    projector as unknown as AuditLogProjector,
  );
  return { sut, projector };
}

// Issue #136: the System Admin's correction of a product's composition in use
// is the product's one `Edited` entry — its name corrected in the same edit
// included — with the `component` lines of what changed.
describe('ProductCompositionCorrectedAuditHandler', () => {
  it('projects it as a Product Edited entry with the component lines that changed', async () => {
    const { sut, projector } = makeSut();

    await sut.handle(
      new ProductCompositionCorrected(
        'product-1',
        previous,
        current,
        'کابل NYY',
        'کابل NYY',
        'path',
        'path',
      ),
    );

    expect(projector.project).toHaveBeenCalledWith(
      AuditRecordType.Product,
      'product-1',
      AuditAction.Edited,
      [
        {
          field: 'component',
          previousValue: 'مغزی: مسی',
          newValue: 'مغزی: آلومینیوم',
        },
      ],
    );
  });

  // Issue #141: a naming changed in the same edit rides in the same entry,
  // after the name, read as ProductRenamed's naming line is.
  it('puts a naming changed in the same edit after the name, in the same entry', async () => {
    const { sut, projector } = makeSut();

    await sut.handle(
      new ProductCompositionCorrected(
        'product-1',
        previous,
        current,
        'کابل NYY دستی',
        '',
        'manual',
        'path',
      ),
    );

    expect(projector.project).toHaveBeenCalledWith(
      AuditRecordType.Product,
      'product-1',
      AuditAction.Edited,
      [
        { field: 'name', previousValue: 'کابل NYY دستی', newValue: '' },
        { field: 'naming', previousValue: 'دستی', newValue: 'بر اساس مسیر' },
        {
          field: 'component',
          previousValue: 'مغزی: مسی',
          newValue: 'مغزی: آلومینیوم',
        },
      ],
    );
  });

  it('puts a name corrected in the same edit first, in the same entry', async () => {
    const { sut, projector } = makeSut();

    await sut.handle(
      new ProductCompositionCorrected(
        'product-1',
        previous,
        current,
        'کابل NYY',
        'کابل NYY-2',
        'path',
        'path',
      ),
    );

    expect(projector.project).toHaveBeenCalledTimes(1);
    expect(projector.project).toHaveBeenCalledWith(
      AuditRecordType.Product,
      'product-1',
      AuditAction.Edited,
      [
        { field: 'name', previousValue: 'کابل NYY', newValue: 'کابل NYY-2' },
        {
          field: 'component',
          previousValue: 'مغزی: مسی',
          newValue: 'مغزی: آلومینیوم',
        },
      ],
    );
  });

  it('reads an added component as a line from nothing', async () => {
    const { sut, projector } = makeSut();

    await sut.handle(
      new ProductCompositionCorrected(
        'product-1',
        previous,
        [...previous, { name: 'زره', materials: [{ name: 'فولاد' }] }],
        'کابل NYY',
        'کابل NYY',
        'path',
        'path',
      ),
    );

    expect(projector.project).toHaveBeenCalledWith(
      AuditRecordType.Product,
      'product-1',
      AuditAction.Edited,
      [{ field: 'component', previousValue: '', newValue: 'زره: فولاد' }],
    );
  });

  it('is subscribed to the audit trail', () => {
    expect(EventHandlers).toEqual(
      expect.arrayContaining([ProductCompositionCorrectedAuditHandler]),
    );
  });
});
