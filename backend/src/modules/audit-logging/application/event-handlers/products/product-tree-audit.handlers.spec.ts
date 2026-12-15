import { EventHandlers } from '@audit-logging/application/event-handlers';
import {
  AuditAction,
  AuditRecordType,
} from '@audit-logging/application/service/audit-log.repository';
import { AuditLogProjector } from '@audit-logging/application/service/audit-log-projector.service';
import { ProductFolderDeleted } from '@products/domain/events/product-folder-deleted.event';
import { ProductFolderEdited } from '@products/domain/events/product-folder-edited.event';
import { ProductFolderMoved } from '@products/domain/events/product-folder-moved.event';
import { ProductFolderRegistered } from '@products/domain/events/product-folder-registered.event';
import { ProductFullNameChanged } from '@products/domain/events/product-full-name-changed.event';
import { ProductMoved } from '@products/domain/events/product-moved.event';
import { ProductRenamed } from '@products/domain/events/product-renamed.event';

import { ProductFolderDeletedAuditHandler } from './product-folder-deleted.handler';
import { ProductFolderEditedAuditHandler } from './product-folder-edited.handler';
import { ProductFolderMovedAuditHandler } from './product-folder-moved.handler';
import { ProductFolderRegisteredAuditHandler } from './product-folder-registered.handler';
import { ProductFullNameChangedAuditHandler } from './product-full-name-changed.handler';
import { ProductMovedAuditHandler } from './product-moved.handler';
import { ProductRenamedAuditHandler } from './product-renamed.handler';

function fakeProjector() {
  const projector = { project: jest.fn(() => Promise.resolve()) };
  return {
    projector,
    port: projector as unknown as AuditLogProjector,
  };
}

// The product tree's audit entries (ADR 0007): a folder's four, and a
// product's move and the full-name changes a folder above causes.
describe('product tree audit handlers', () => {
  it('projects a folder registered as a ProductFolder Registered entry with its name, code and full name and code', async () => {
    const { projector, port } = fakeProjector();

    await new ProductFolderRegisteredAuditHandler(port).handle(
      new ProductFolderRegistered(
        'f-1',
        'f-0',
        'UTP',
        '003',
        'شبکه UTP',
        '02/003',
      ),
    );

    expect(projector.project).toHaveBeenCalledWith(
      AuditRecordType.ProductFolder,
      'f-1',
      AuditAction.Registered,
      [
        { field: 'name', previousValue: '', newValue: 'UTP' },
        { field: 'code', previousValue: '', newValue: '003' },
        { field: 'fullName', previousValue: '', newValue: 'شبکه UTP' },
        { field: 'fullCode', previousValue: '', newValue: '02/003' },
      ],
    );
  });

  it('projects a folder edited as an Edited entry with the lines that changed only', async () => {
    const { projector, port } = fakeProjector();

    await new ProductFolderEditedAuditHandler(port).handle(
      new ProductFolderEdited('f-1', 'UTP', 'FTP', '003', '003'),
    );

    expect(projector.project).toHaveBeenCalledWith(
      AuditRecordType.ProductFolder,
      'f-1',
      AuditAction.Edited,
      [{ field: 'name', previousValue: 'UTP', newValue: 'FTP' }],
    );
  });

  it('projects a folder moved as a Moved entry naming its parent before and after, the root as -', async () => {
    const { projector, port } = fakeProjector();

    await new ProductFolderMovedAuditHandler(port).handle(
      new ProductFolderMoved('f-1', 'f-0', null, 'شبکه', '', '03', '03'),
    );

    expect(projector.project).toHaveBeenCalledWith(
      AuditRecordType.ProductFolder,
      'f-1',
      AuditAction.Moved,
      [{ field: 'parent', previousValue: 'شبکه', newValue: '-' }],
    );
  });

  it('projects a folder deleted as a Deleted entry with its name, code and full name', async () => {
    const { projector, port } = fakeProjector();

    await new ProductFolderDeletedAuditHandler(port).handle(
      new ProductFolderDeleted('f-1', 'f-0', 'UTP', '003', 'شبکه UTP'),
    );

    expect(projector.project).toHaveBeenCalledWith(
      AuditRecordType.ProductFolder,
      'f-1',
      AuditAction.Deleted,
      [
        { field: 'name', previousValue: 'UTP', newValue: '' },
        { field: 'code', previousValue: '003', newValue: '' },
        { field: 'fullName', previousValue: 'شبکه UTP', newValue: '' },
      ],
    );
  });

  it('projects a product moved as a Product Moved entry with its full name and code before and after', async () => {
    const { projector, port } = fakeProjector();

    await new ProductMovedAuditHandler(port).handle(
      new ProductMoved(
        'p-1',
        'f-1',
        'f-2',
        'شبکه LEGRAND',
        'قدرت LEGRAND',
        '02/07',
        '01/07',
        '07',
        '07',
      ),
    );

    expect(projector.project).toHaveBeenCalledWith(
      AuditRecordType.Product,
      'p-1',
      AuditAction.Moved,
      [
        {
          field: 'fullName',
          previousValue: 'شبکه LEGRAND',
          newValue: 'قدرت LEGRAND',
        },
        { field: 'fullCode', previousValue: '02/07', newValue: '01/07' },
      ],
    );
  });

  // Issue #148: the destination gives a moved node its code.
  it("adds a 'code' line to a folder's move when its code changed", async () => {
    const { projector, port } = fakeProjector();

    await new ProductFolderMovedAuditHandler(port).handle(
      new ProductFolderMoved('f-1', 'f-0', null, 'شبکه', '', 'tmp-3', '02'),
    );

    expect(projector.project).toHaveBeenCalledWith(
      AuditRecordType.ProductFolder,
      'f-1',
      AuditAction.Moved,
      [
        { field: 'parent', previousValue: 'شبکه', newValue: '-' },
        { field: 'code', previousValue: 'tmp-3', newValue: '02' },
      ],
    );
  });

  it("adds a 'code' line to a product's move when its code changed", async () => {
    const { projector, port } = fakeProjector();

    await new ProductMovedAuditHandler(port).handle(
      new ProductMoved(
        'p-1',
        'f-1',
        'f-2',
        'شبکه LEGRAND',
        'قدرت LEGRAND',
        '02/07',
        '01/01',
        '07',
        '01',
      ),
    );

    expect(projector.project).toHaveBeenCalledWith(
      AuditRecordType.Product,
      'p-1',
      AuditAction.Moved,
      [
        {
          field: 'fullName',
          previousValue: 'شبکه LEGRAND',
          newValue: 'قدرت LEGRAND',
        },
        { field: 'fullCode', previousValue: '02/07', newValue: '01/01' },
        { field: 'code', previousValue: '07', newValue: '01' },
      ],
    );
  });

  it("projects a product's full name changed by a folder above as a Product Edited entry with the lines that changed", async () => {
    const { projector, port } = fakeProjector();

    await new ProductFullNameChangedAuditHandler(port).handle(
      new ProductFullNameChanged(
        'p-1',
        'شبکه LEGRAND',
        'شبکه‌ها LEGRAND',
        '02/7',
        '02/7',
        'f-1',
      ),
    );

    expect(projector.project).toHaveBeenCalledWith(
      AuditRecordType.Product,
      'p-1',
      AuditAction.Edited,
      [
        {
          field: 'fullName',
          previousValue: 'شبکه LEGRAND',
          newValue: 'شبکه‌ها LEGRAND',
        },
      ],
    );
  });

  it("projects a product's code edited alone as one 'code' line, no 'name' line", async () => {
    const { projector, port } = fakeProjector();

    await new ProductRenamedAuditHandler(port).handle(
      new ProductRenamed('p-1', 'LEGRAND', 'LEGRAND', '7', '8', 'path', 'path'),
    );

    expect(projector.project).toHaveBeenCalledWith(
      AuditRecordType.Product,
      'p-1',
      AuditAction.Edited,
      [{ field: 'code', previousValue: '7', newValue: '8' }],
    );
  });

  it('projects a name and code edited together as a name and a code line', async () => {
    const { projector, port } = fakeProjector();

    await new ProductRenamedAuditHandler(port).handle(
      new ProductRenamed('p-1', 'LEGRAND', 'NEXANS', '7', '8', 'path', 'path'),
    );

    expect(projector.project).toHaveBeenCalledWith(
      AuditRecordType.Product,
      'p-1',
      AuditAction.Edited,
      [
        { field: 'name', previousValue: 'LEGRAND', newValue: 'NEXANS' },
        { field: 'code', previousValue: '7', newValue: '8' },
      ],
    );
  });

  // Issue #141: how its full name is made, in the words the reader knows.
  it("projects a product's naming changed alone as one 'naming' line", async () => {
    const { projector, port } = fakeProjector();

    await new ProductRenamedAuditHandler(port).handle(
      new ProductRenamed(
        'p-1',
        'LEGRAND',
        'LEGRAND',
        '7',
        '7',
        'path',
        'manual',
      ),
    );

    expect(projector.project).toHaveBeenCalledWith(
      AuditRecordType.Product,
      'p-1',
      AuditAction.Edited,
      [{ field: 'naming', previousValue: 'بر اساس مسیر', newValue: 'دستی' }],
    );
  });

  it("projects a name and naming changed together, the 'naming' line last", async () => {
    const { projector, port } = fakeProjector();

    await new ProductRenamedAuditHandler(port).handle(
      new ProductRenamed(
        'p-1',
        'کابل لگراند',
        'LEGRAND',
        '7',
        '7',
        'manual',
        'path',
      ),
    );

    expect(projector.project).toHaveBeenCalledWith(
      AuditRecordType.Product,
      'p-1',
      AuditAction.Edited,
      [
        { field: 'name', previousValue: 'کابل لگراند', newValue: 'LEGRAND' },
        { field: 'naming', previousValue: 'دستی', newValue: 'بر اساس مسیر' },
      ],
    );
  });

  it('subscribes the audit trail to every product-tree event', () => {
    expect(EventHandlers).toEqual(
      expect.arrayContaining([
        ProductFolderRegisteredAuditHandler,
        ProductFolderEditedAuditHandler,
        ProductFolderMovedAuditHandler,
        ProductFolderDeletedAuditHandler,
        ProductMovedAuditHandler,
        ProductFullNameChangedAuditHandler,
      ]),
    );
  });
});
