import {
  AuditAction,
  AuditRecordType,
} from '@audit-logging/application/service/audit-log.repository';
import { AuditLogProjector } from '@audit-logging/application/service/audit-log-projector.service';
import { ProductClassified } from '@products/domain/events/product-classified.event';
import { ProductDeleted } from '@products/domain/events/product-deleted.event';
import { ProductRegistered } from '@products/domain/events/product-registered.event';
import { ProductRenamed } from '@products/domain/events/product-renamed.event';

import { ProductClassifiedAuditHandler } from './product-classified.handler';
import { ProductDeletedAuditHandler } from './product-deleted.handler';
import { ProductRegisteredAuditHandler } from './product-registered.handler';
import { ProductRenamedAuditHandler } from './product-renamed.handler';

function fakeProjector() {
  return { project: jest.fn().mockResolvedValue() };
}

describe('products audit handlers', () => {
  it('projects a ProductRegistered event as a Product Registered entry showing its name and its place in the product tree', async () => {
    const projector = fakeProjector();
    const sut = new ProductRegisteredAuditHandler(
      projector as unknown as AuditLogProjector,
    );

    await sut.handle(
      new ProductRegistered(
        'product-1',
        'Widget',
        'P-1',
        null,
        'Widget',
        'P-1',
      ),
    );

    expect(projector.project).toHaveBeenCalledWith(
      AuditRecordType.Product,
      'product-1',
      AuditAction.Registered,
      [
        { field: 'name', previousValue: '', newValue: 'Widget' },
        { field: 'code', previousValue: '', newValue: 'P-1' },
        { field: 'fullName', previousValue: '', newValue: 'Widget' },
        { field: 'fullCode', previousValue: '', newValue: 'P-1' },
      ],
    );
  });

  it("projects a ProductRenamed event as a Product Edited entry with the 'name' field's before/after", async () => {
    const projector = fakeProjector();
    const sut = new ProductRenamedAuditHandler(
      projector as unknown as AuditLogProjector,
    );

    await sut.handle(
      new ProductRenamed(
        'product-1',
        'Widget',
        'Gadget',
        'P-1',
        'P-1',
        'automatic',
        'automatic',
      ),
    );

    expect(projector.project).toHaveBeenCalledWith(
      AuditRecordType.Product,
      'product-1',
      AuditAction.Edited,
      [{ field: 'name', previousValue: 'Widget', newValue: 'Gadget' }],
    );
  });

  it('projects ProductClassified as a Product Classified entry with the old and new name', async () => {
    const projector = fakeProjector();
    const sut = new ProductClassifiedAuditHandler(
      projector as unknown as AuditLogProjector,
    );

    await sut.handle(
      new ProductClassified(
        'product-1',
        'کابل مس *',
        'شبکه مس',
        'TMP-254',
        '01',
        'TMP-254',
        '02/03/01',
        'folder-1',
        'manual',
        'automatic',
      ),
    );

    expect(projector.project).toHaveBeenCalledWith(
      AuditRecordType.Product,
      'product-1',
      AuditAction.Classified,
      [
        { field: 'name', previousValue: 'کابل مس *', newValue: 'شبکه مس' },
        { field: 'code', previousValue: 'TMP-254', newValue: '01' },
        { field: 'naming', previousValue: 'دستی', newValue: 'خودکار' },
        { field: 'fullName', previousValue: 'کابل مس *', newValue: 'شبکه مس' },
        { field: 'fullCode', previousValue: 'TMP-254', newValue: '02/03/01' },
      ],
    );
  });

  it('projects a ProductDeleted event as a Product Deleted entry showing the deleted name and its place in the product tree', async () => {
    const projector = fakeProjector();
    const sut = new ProductDeletedAuditHandler(
      projector as unknown as AuditLogProjector,
    );

    await sut.handle(
      new ProductDeleted('product-1', 'Widget', 'P-1', 'شبکه Widget', '02/P-1'),
    );

    expect(projector.project).toHaveBeenCalledWith(
      AuditRecordType.Product,
      'product-1',
      AuditAction.Deleted,
      [
        { field: 'name', previousValue: 'Widget', newValue: '' },
        { field: 'code', previousValue: 'P-1', newValue: '' },
        { field: 'fullName', previousValue: 'شبکه Widget', newValue: '' },
        { field: 'fullCode', previousValue: '02/P-1', newValue: '' },
      ],
    );
  });
});
