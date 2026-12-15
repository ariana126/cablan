import { EventHandlers } from '@audit-logging/application/event-handlers';
import {
  AuditAction,
  AuditRecordType,
} from '@audit-logging/application/service/audit-log.repository';
import { AuditLogProjector } from '@audit-logging/application/service/audit-log-projector.service';
import { ProductFolderEdited } from '@products/domain/events/product-folder-edited.event';
import { ProductFullNameChanged } from '@products/domain/events/product-full-name-changed.event';
import { ProductRenamed } from '@products/domain/events/product-renamed.event';

import { ProductFolderEditedAuditHandler } from './product-folder-edited.handler';
import { ProductFullNameChangedAuditHandler } from './product-full-name-changed.handler';
import { ProductRenamedAuditHandler } from './product-renamed.handler';

function fakeProjector() {
  const projector = { project: jest.fn(() => Promise.resolve()) };
  return {
    projector,
    port: projector as unknown as AuditLogProjector,
  };
}

// The product tree's audit entries (ADR 0007): a folder's code, and
// what a product's own edit or its classification changes of it.
describe('product tree audit handlers', () => {
  it('projects a folder edited as an Edited entry with the code before and after', async () => {
    const { projector, port } = fakeProjector();

    await new ProductFolderEditedAuditHandler(port).handle(
      new ProductFolderEdited('f-1', '01', '05'),
    );

    expect(projector.project).toHaveBeenCalledWith(
      AuditRecordType.ProductFolder,
      'f-1',
      AuditAction.Edited,
      [{ field: 'code', previousValue: '01', newValue: '05' }],
    );
  });

  it("projects a product's full name changed by its classification as a Product Edited entry with the lines that changed", async () => {
    const { projector, port } = fakeProjector();

    await new ProductFullNameChangedAuditHandler(port).handle(
      new ProductFullNameChanged(
        'p-1',
        'شبکه LEGRAND',
        'شبکه‌ها LEGRAND',
        '02/7',
        '02/7',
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
      new ProductRenamed(
        'p-1',
        'LEGRAND',
        'LEGRAND',
        '7',
        '8',
        'automatic',
        'automatic',
      ),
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
      new ProductRenamed(
        'p-1',
        'LEGRAND',
        'NEXANS',
        '7',
        '8',
        'automatic',
        'automatic',
      ),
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
        'automatic',
        'manual',
      ),
    );

    expect(projector.project).toHaveBeenCalledWith(
      AuditRecordType.Product,
      'p-1',
      AuditAction.Edited,
      [{ field: 'naming', previousValue: 'خودکار', newValue: 'دستی' }],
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
        'automatic',
      ),
    );

    expect(projector.project).toHaveBeenCalledWith(
      AuditRecordType.Product,
      'p-1',
      AuditAction.Edited,
      [
        { field: 'name', previousValue: 'کابل لگراند', newValue: 'LEGRAND' },
        { field: 'naming', previousValue: 'دستی', newValue: 'خودکار' },
      ],
    );
  });

  it('subscribes the audit trail to every product-tree event', () => {
    expect(EventHandlers).toEqual(
      expect.arrayContaining([
        ProductFolderEditedAuditHandler,
        ProductFullNameChangedAuditHandler,
      ]),
    );
  });
});
