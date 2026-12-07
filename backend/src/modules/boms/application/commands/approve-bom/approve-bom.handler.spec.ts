import { InMemoryBomRepository } from '@boms/application/support/in-memory-bom-repository';
import { Bom } from '@boms/domain/bom.aggregate';
import { BomAlreadyReviewed } from '@boms/domain/exceptions/bom-already-reviewed.exception';
import { ApprovalStatus } from '@boms/domain/value/approval-status';
import { BomComponentLine } from '@boms/domain/value/bom-component-line.vo';
import { BomMaterialLine } from '@boms/domain/value/bom-material-line.vo';
import { MiClone } from '@boms/domain/value/mi-clone';
import { OrderNumber } from '@boms/domain/value/order-number.vo';
import { TrackingNumber } from '@boms/domain/value/tracking-number.vo';
import { Weight } from '@boms/domain/value/weight.vo';
import { EntityNotFound, Identity } from '@framework/domain';

import { ApproveBomCommand } from './approve-bom.command';
import { ApproveBomHandler } from './approve-bom.handler';

function seedBom(bomRepository: InMemoryBomRepository): Bom {
  return bomRepository.seed(
    Bom.registerUnsampled(
      MiClone.of({
        manufacturingInstructionId: Identity.new(),
        miCode: '1234',
        productName: 'Product 1',
        productCode: 'P-1',
        standardLength: 305,
      }),
      Identity.new(),
      OrderNumber.fromString('ORD-5002'),
      TrackingNumber.fromString('TRK-5002'),
      undefined,
      'نیکروش',
      [
        BomComponentLine.of(Identity.new(), 'Bolt', [
          BomMaterialLine.of(Identity.new(), 'Steel Rod', Weight.ofGrams(150)),
        ]),
      ],
    ),
  );
}

describe('ApproveBomHandler', () => {
  it('approves a pending daily BOM as the reviewer', async () => {
    const bomRepository = new InMemoryBomRepository();
    const bom = seedBom(bomRepository);
    const sut = new ApproveBomHandler(bomRepository);

    await sut.execute(new ApproveBomCommand(bom.id, 'مصطفی'));

    const saved = await bomRepository.get(bom.id);
    expect(saved.approvalStatus()).toBe(ApprovalStatus.Approved);
    expect(saved.reviewedBy()).toBe('مصطفی');
    expect(bomRepository.timesSaved(bom.id)).toBe(1);
  });

  it('refuses to approve an approved daily BOM, saving nothing', async () => {
    const bomRepository = new InMemoryBomRepository();
    const bom = seedBom(bomRepository);
    bom.approve('مصطفی');
    const sut = new ApproveBomHandler(bomRepository);

    await expect(
      sut.execute(new ApproveBomCommand(bom.id, 'یاشار')),
    ).rejects.toBeInstanceOf(BomAlreadyReviewed);
    expect(bomRepository.timesSaved(bom.id)).toBe(0);
  });

  it('rejects approving a daily BOM that does not exist', async () => {
    const sut = new ApproveBomHandler(new InMemoryBomRepository());

    await expect(
      sut.execute(new ApproveBomCommand(Identity.new(), 'مصطفی')),
    ).rejects.toBeInstanceOf(EntityNotFound);
  });
});
