import { Identity } from '@framework/domain';

import { ManufacturingInstructionDeleted } from './events/manufacturing-instruction-deleted.event';
import { ManufacturingInstructionEdited } from './events/manufacturing-instruction-edited.event';
import { ManufacturingInstructionRegistered } from './events/manufacturing-instruction-registered.event';
import { MiCompositionDuplicateEntry } from './exceptions/mi-composition-duplicate-entry.exception';
import { ManufacturingInstruction } from './manufacturing-instruction.aggregate';
import { MiCode } from './value/mi-code.vo';
import { MiComponentLine } from './value/mi-component-line.vo';
import { MiMaterialLine } from './value/mi-material-line.vo';
import { MiProduct } from './value/mi-product.vo';
import { MiReference } from './value/mi-reference.vo';
import { StandardLength } from './value/standard-length.vo';

const conductor = Identity.new();
const insulation = Identity.new();
const sheath = Identity.new();
const copper = Identity.new();
const tin = Identity.new();
const xlpe = Identity.new();
const pvc = Identity.new();
const cableNyy = MiProduct.of(Identity.new(), 'کابل NYY', 'P-1');

const conductorLine = () =>
  MiComponentLine.of(conductor, 'هادی', [
    MiMaterialLine.of(copper, 'مس'),
    MiMaterialLine.of(tin, 'قلع'),
  ]);
const insulationLine = () =>
  MiComponentLine.of(insulation, 'عایق', [MiMaterialLine.of(xlpe, 'XLPE')]);
const sheathLine = () =>
  MiComponentLine.of(sheath, 'روکش', [MiMaterialLine.of(pvc, 'PVC')]);

function registered(
  components: MiComponentLine[] = [
    conductorLine(),
    insulationLine(),
    sheathLine(),
  ],
): ManufacturingInstruction {
  return ManufacturingInstruction.register({
    miCode: MiCode.fromString('MI-100'),
    standardLength: StandardLength.of(305),
    product: cableNyy,
    components,
  });
}

function existing(): ManufacturingInstruction {
  const mi = registered();
  mi.releaseEvents();
  return mi;
}

function errorThrownBy(act: () => unknown): unknown {
  try {
    act();
  } catch (error) {
    return error;
  }
  return undefined;
}

describe('ManufacturingInstruction', () => {
  describe('registering it', () => {
    it('records a ManufacturingInstructionRegistered carrying its code, length, product and composition', () => {
      const sut = registered([conductorLine(), sheathLine()]);

      expect(sut.releaseEvents()).toEqual([
        new ManufacturingInstructionRegistered(sut.id.asString(), {
          miCode: 'MI-100',
          standardLength: 305,
          productId: cableNyy.productId().asString(),
          productName: 'کابل NYY',
          productCode: 'P-1',
          components: [
            { name: 'هادی', materials: [{ name: 'مس' }, { name: 'قلع' }] },
            { name: 'روکش', materials: [{ name: 'PVC' }] },
          ],
        }),
      ]);
    });

    it('refuses an MI with no component', () => {
      expect(() => registered([])).toThrow(
        'A manufacturing instruction must have at least one component',
      );
    });

    it('refuses a component held twice', () => {
      expect(
        errorThrownBy(() => registered([sheathLine(), sheathLine()])),
      ).toEqual(MiCompositionDuplicateEntry.forComponent('روکش'));
    });

    it('refuses a material held twice in one component', () => {
      expect(
        errorThrownBy(() =>
          registered([
            MiComponentLine.of(conductor, 'هادی', [
              MiMaterialLine.of(copper, 'مس'),
              MiMaterialLine.of(copper, 'مس'),
            ]),
          ]),
        ),
      ).toEqual(MiCompositionDuplicateEntry.forMaterial('هادی', 'مس'));
    });

    it('allows one material in two components', () => {
      expect(() =>
        registered([
          conductorLine(),
          MiComponentLine.of(sheath, 'روکش', [MiMaterialLine.of(copper, 'مس')]),
        ]),
      ).not.toThrow();
    });
  });

  describe('editing it', () => {
    it('records one line per field that changed', () => {
      const sut = existing();
      const otherProduct = MiProduct.of(Identity.new(), 'کابل افشان', null);

      sut.edit({
        miCode: MiCode.fromString('MI-200'),
        standardLength: StandardLength.of(310),
        product: otherProduct,
      });

      expect(sut.releaseEvents()).toEqual([
        new ManufacturingInstructionEdited(
          sut.id.asString(),
          'MI-200',
          [
            { field: 'miCode', previousValue: 'MI-100', newValue: 'MI-200' },
            { field: 'standardLength', previousValue: '305', newValue: '310' },
            {
              field: 'productId',
              previousValue: cableNyy.productId().asString(),
              newValue: otherProduct.productId().asString(),
            },
            {
              field: 'productName',
              previousValue: 'کابل NYY',
              newValue: 'کابل افشان',
            },
            { field: 'productCode', previousValue: 'P-1', newValue: '' },
          ],
          null,
        ),
      ]);
      expect(sut.product()).toEqual(otherProduct);
    });

    it('records nothing for an edit resending it as it is', () => {
      const sut = existing();

      sut.edit({
        miCode: MiCode.fromString('MI-100'),
        standardLength: StandardLength.of(305),
        product: cableNyy,
        components: [conductorLine(), insulationLine(), sheathLine()],
      });

      expect(sut.releaseEvents()).toEqual([]);
    });

    it('reads its components reordered as one componentOrder line, each keeping its materials', () => {
      const sut = existing();

      sut.edit({
        miCode: MiCode.fromString('MI-100'),
        standardLength: StandardLength.of(305),
        product: cableNyy,
        components: [sheathLine(), conductorLine(), insulationLine()],
      });

      expect(sut.components()).toEqual([
        sheathLine(),
        conductorLine(),
        insulationLine(),
      ]);
      expect(sut.releaseEvents()).toEqual([
        new ManufacturingInstructionEdited(
          sut.id.asString(),
          'MI-100',
          [
            {
              field: 'componentOrder',
              previousValue: 'هادی، عایق، روکش',
              newValue: 'روکش، هادی، عایق',
            },
          ],
          null,
        ),
      ]);
    });

    it('records a new composition with the composition before and after', () => {
      const sut = existing();
      const aluminium = Identity.new();

      sut.edit({
        miCode: MiCode.fromString('MI-100'),
        standardLength: StandardLength.of(305),
        product: cableNyy,
        components: [
          MiComponentLine.of(conductor, 'هادی', [
            MiMaterialLine.of(aluminium, 'آلومینیوم'),
          ]),
        ],
      });

      expect(sut.releaseEvents()).toEqual([
        new ManufacturingInstructionEdited(sut.id.asString(), 'MI-100', [], {
          previous: [
            { name: 'هادی', materials: [{ name: 'مس' }, { name: 'قلع' }] },
            { name: 'عایق', materials: [{ name: 'XLPE' }] },
            { name: 'روکش', materials: [{ name: 'PVC' }] },
          ],
          current: [{ name: 'هادی', materials: [{ name: 'آلومینیوم' }] }],
        }),
      ]);
    });

    it('refuses a new composition holding a component twice, changing nothing', () => {
      const sut = existing();

      expect(
        errorThrownBy(() =>
          sut.edit({
            miCode: MiCode.fromString('MI-100'),
            standardLength: StandardLength.of(305),
            product: cableNyy,
            components: [sheathLine(), sheathLine()],
          }),
        ),
      ).toEqual(MiCompositionDuplicateEntry.forComponent('روکش'));
      expect(sut.components()).toHaveLength(3);
    });
  });

  describe('telling what an edit changes', () => {
    it('is a reordering for the same lines in another order', () => {
      expect(
        existing().reordersComponents([
          insulationLine(),
          sheathLine(),
          conductorLine(),
        ]),
      ).toBe(true);
    });

    it('is no reordering for its composition resent as it is', () => {
      expect(
        existing().reordersComponents([
          conductorLine(),
          insulationLine(),
          sheathLine(),
        ]),
      ).toBe(false);
    });

    it("is no reordering when a component's materials change order", () => {
      expect(
        existing().reordersComponents([
          MiComponentLine.of(conductor, 'هادی', [
            MiMaterialLine.of(tin, 'قلع'),
            MiMaterialLine.of(copper, 'مس'),
          ]),
          insulationLine(),
          sheathLine(),
        ]),
      ).toBe(false);
    });
  });

  it('gives a standard BOM its recipe: its id and composition', () => {
    const sut = existing();

    expect(sut.recipe()).toEqual({
      manufacturingInstructionId: sut.id,
      components: [conductorLine(), insulationLine(), sheathLine()],
    });
  });

  it('gives a standard BOM’s events its particulars: its id, code, length and product name', () => {
    const sut = existing();

    expect(sut.reference()).toEqual(
      MiReference.of(
        sut.id,
        MiCode.fromString('MI-100'),
        StandardLength.of(305),
        'کابل NYY',
      ),
    );
  });

  it('deleting it records a ManufacturingInstructionDeleted carrying it as it stood', () => {
    const sut = existing();

    sut.delete();

    const events = sut.releaseEvents();
    expect(events).toHaveLength(1);
    expect(events[0]).toBeInstanceOf(ManufacturingInstructionDeleted);
    expect((events[0] as ManufacturingInstructionDeleted).snapshot.miCode).toBe(
      'MI-100',
    );
  });
});
