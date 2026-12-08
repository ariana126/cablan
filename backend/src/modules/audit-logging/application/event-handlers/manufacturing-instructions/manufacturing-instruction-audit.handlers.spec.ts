import {
  AuditAction,
  AuditRecordType,
} from '@audit-logging/application/service/audit-log.repository';
import { AuditLogProjector } from '@audit-logging/application/service/audit-log-projector.service';
import { ManufacturingInstructionSnapshot } from '@manufacturing-instructions/domain/events/manufacturing-instruction.snapshot';
import { ManufacturingInstructionDeleted } from '@manufacturing-instructions/domain/events/manufacturing-instruction-deleted.event';
import { ManufacturingInstructionEdited } from '@manufacturing-instructions/domain/events/manufacturing-instruction-edited.event';
import { ManufacturingInstructionRegistered } from '@manufacturing-instructions/domain/events/manufacturing-instruction-registered.event';

import { ManufacturingInstructionDeletedAuditHandler } from './manufacturing-instruction-deleted.handler';
import { ManufacturingInstructionEditedAuditHandler } from './manufacturing-instruction-edited.handler';
import { ManufacturingInstructionRegisteredAuditHandler } from './manufacturing-instruction-registered.handler';

function fakeProjector() {
  return { project: jest.fn().mockResolvedValue() };
}

const snapshot: ManufacturingInstructionSnapshot = {
  miCode: 'MI-100',
  standardLength: 305,
  productId: 'product-1',
  productName: 'کابل NYY',
  productCode: 'P-1',
  components: [
    { name: 'مغزی', materials: [{ name: 'مسی' }, { name: 'قلع' }] },
    { name: 'روکش', materials: [{ name: 'PVC' }] },
  ],
};

describe('manufacturing instruction audit handlers', () => {
  it('records an MI registered as a «روش تولید» entry with its code, product, length and composition', async () => {
    const projector = fakeProjector();
    const sut = new ManufacturingInstructionRegisteredAuditHandler(
      projector as unknown as AuditLogProjector,
    );

    await sut.handle(new ManufacturingInstructionRegistered('mi-1', snapshot));

    expect(projector.project).toHaveBeenCalledWith(
      AuditRecordType.ManufacturingInstruction,
      'mi-1',
      AuditAction.Registered,
      [
        { field: 'miCode', previousValue: '', newValue: 'MI-100' },
        { field: 'productName', previousValue: '', newValue: 'کابل NYY' },
        { field: 'standardLength', previousValue: '', newValue: '305' },
        { field: 'component', previousValue: '', newValue: 'مغزی: مسی، قلع' },
        { field: 'component', previousValue: '', newValue: 'روکش: PVC' },
      ],
    );
  });

  it('records an MI edited with its own change lines, then its composition before and after', async () => {
    const projector = fakeProjector();
    const sut = new ManufacturingInstructionEditedAuditHandler(
      projector as unknown as AuditLogProjector,
    );

    await sut.handle(
      new ManufacturingInstructionEdited(
        'mi-1',
        'MI-100',
        [{ field: 'standardLength', previousValue: '305', newValue: '310' }],
        {
          previous: [{ name: 'مغزی', materials: [{ name: 'مسی' }] }],
          current: [{ name: 'مغزی', materials: [{ name: 'آلومینیوم' }] }],
        },
      ),
    );

    expect(projector.project).toHaveBeenCalledWith(
      AuditRecordType.ManufacturingInstruction,
      'mi-1',
      AuditAction.Edited,
      [
        { field: 'standardLength', previousValue: '305', newValue: '310' },
        {
          field: 'component',
          previousValue: 'مغزی: مسی',
          newValue: 'مغزی: آلومینیوم',
        },
      ],
    );
  });

  // Issue #147: the System Admin's full correction of an MI in use is one
  // entry too — a removed material reads in its component's line, a removed
  // component as its line emptied.
  it('records a correction of MI code, product and removals as one entry', async () => {
    const projector = fakeProjector();
    const sut = new ManufacturingInstructionEditedAuditHandler(
      projector as unknown as AuditLogProjector,
    );
    const changes = [
      { field: 'miCode', previousValue: 'MI-100', newValue: 'MI-101' },
      {
        field: 'productName',
        previousValue: 'کابل NYY',
        newValue: 'کابل افشان',
      },
    ];

    await sut.handle(
      new ManufacturingInstructionEdited('mi-1', 'MI-101', changes, {
        previous: snapshot.components,
        current: [{ name: 'مغزی', materials: [{ name: 'مسی' }] }],
      }),
    );

    expect(projector.project).toHaveBeenCalledWith(
      AuditRecordType.ManufacturingInstruction,
      'mi-1',
      AuditAction.Edited,
      [
        ...changes,
        {
          field: 'component',
          previousValue: 'مغزی: مسی، قلع',
          newValue: 'مغزی: مسی',
        },
        { field: 'component', previousValue: 'روکش: PVC', newValue: '' },
      ],
    );
  });

  it('records a reordering as its one componentOrder line', async () => {
    const projector = fakeProjector();
    const sut = new ManufacturingInstructionEditedAuditHandler(
      projector as unknown as AuditLogProjector,
    );
    const reordered = {
      field: 'componentOrder',
      previousValue: 'هادی، عایق، روکش',
      newValue: 'روکش، هادی، عایق',
    };

    await sut.handle(
      new ManufacturingInstructionEdited('mi-1', 'MI-100', [reordered], null),
    );

    expect(projector.project).toHaveBeenCalledWith(
      AuditRecordType.ManufacturingInstruction,
      'mi-1',
      AuditAction.Edited,
      [reordered],
    );
  });

  it('records an MI deleted with everything it held', async () => {
    const projector = fakeProjector();
    const sut = new ManufacturingInstructionDeletedAuditHandler(
      projector as unknown as AuditLogProjector,
    );

    await sut.handle(new ManufacturingInstructionDeleted('mi-1', snapshot));

    expect(projector.project).toHaveBeenCalledWith(
      AuditRecordType.ManufacturingInstruction,
      'mi-1',
      AuditAction.Deleted,
      expect.arrayContaining([
        { field: 'miCode', previousValue: 'MI-100', newValue: '' },
        { field: 'component', previousValue: 'روکش: PVC', newValue: '' },
      ]),
    );
  });
});
