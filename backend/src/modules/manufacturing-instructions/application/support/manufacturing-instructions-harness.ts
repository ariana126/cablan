import { RecordDependencies } from '@framework/application';
import { ImmediateUnitOfWork } from '@framework/application/support/immediate-unit-of-work';
import { StubCompositionChangePropagator } from '@framework/application/support/stub-composition-change-propagator';
import { StubCompositionOrderPropagator } from '@framework/application/support/stub-composition-order-propagator';
import { StubCorrectionPropagator } from '@framework/application/support/stub-correction-propagator';
import { StubDependentsProbe } from '@framework/application/support/stub-dependents-probe';
import { StubStandardBomPinPropagator } from '@framework/application/support/stub-standard-bom-pin-propagator';
import { Identity } from '@framework/domain';
import { MiCompositionFactory } from '@manufacturing-instructions/application/service/mi-composition.factory';
import { ManufacturingInstruction } from '@manufacturing-instructions/domain/manufacturing-instruction.aggregate';
import { StandardBom } from '@manufacturing-instructions/domain/standard-bom.aggregate';
import { MiCode } from '@manufacturing-instructions/domain/value/mi-code.vo';
import { MiComponentLine } from '@manufacturing-instructions/domain/value/mi-component-line.vo';
import { MiMaterialLine } from '@manufacturing-instructions/domain/value/mi-material-line.vo';
import { MiProduct } from '@manufacturing-instructions/domain/value/mi-product.vo';
import { StandardLength } from '@manufacturing-instructions/domain/value/standard-length.vo';
import { Weight } from '@manufacturing-instructions/domain/value/weight.vo';
import { QueryBus } from '@nestjs/cqrs';

import { InMemoryManufacturingInstructionReads } from './in-memory-manufacturing-instruction-reads';
import { InMemoryManufacturingInstructionRepository } from './in-memory-manufacturing-instruction-repository';
import { InMemoryStandardBomRepository } from './in-memory-standard-bom-repository';
import { StubCatalog } from './stub-catalog';

/** Catalog ids every MI spec composes with. */
export const catalogIds = {
  conductor: Identity.new().asString(),
  insulation: Identity.new().asString(),
  sheath: Identity.new().asString(),
  armour: Identity.new().asString(),
  copper: Identity.new().asString(),
  aluminium: Identity.new().asString(),
  tin: Identity.new().asString(),
  xlpe: Identity.new().asString(),
  pvc: Identity.new().asString(),
  steel: Identity.new().asString(),
};

const names: Record<string, string> = {
  [catalogIds.conductor]: 'هادی',
  [catalogIds.insulation]: 'عایق',
  [catalogIds.sheath]: 'روکش',
  [catalogIds.armour]: 'زره',
  [catalogIds.copper]: 'مسی',
  [catalogIds.aluminium]: 'آلومینیوم',
  [catalogIds.tin]: 'قلع',
  [catalogIds.xlpe]: 'XLPE',
  [catalogIds.pvc]: 'PVC',
  [catalogIds.steel]: 'فولاد',
};

/**
 * Everything an MI or standard-BOM handler collaborates with, in memory: the
 * catalog behind the `QueryBus`, both write repositories and the read ports
 * over them, a dependents probe and every propagator stub — wired into one
 * `RecordDependencies` — and a pinned clock.
 */
export class ManufacturingInstructionsHarness {
  readonly catalog = new StubCatalog();
  readonly productId: Identity;
  readonly otherProductId: Identity;
  instant = new Date('2026-12-01T08:00:00.000Z');
  readonly unitOfWork = new ImmediateUnitOfWork();
  readonly mis = new InMemoryManufacturingInstructionRepository(
    () => this.instant,
    this.unitOfWork,
  );
  readonly standardBoms = new InMemoryStandardBomRepository(() => this.instant);
  readonly reads = new InMemoryManufacturingInstructionReads(
    this.mis,
    this.standardBoms,
    this.unitOfWork,
  );
  readonly probe = new StubDependentsProbe();
  readonly corrections = new StubCorrectionPropagator();
  readonly orders = new StubCompositionOrderPropagator();
  readonly changes = new StubCompositionChangePropagator();
  readonly pins = new StubStandardBomPinPropagator();
  readonly recordDependencies = new RecordDependencies(
    [this.probe],
    [this.corrections],
    [this.orders],
    [this.changes],
  );
  readonly compositionFactory: MiCompositionFactory;

  constructor() {
    this.productId = this.catalog.product('کابل NYY', 'P-1');
    this.otherProductId = this.catalog.product('کابل افشان', 'P-2');
    for (const [id, name] of Object.entries(names)) {
      if (
        [
          catalogIds.conductor,
          catalogIds.insulation,
          catalogIds.sheath,
          catalogIds.armour,
        ].includes(id)
      ) {
        this.catalog.withComponent(id, name);
      } else {
        this.catalog.withMaterial(id, name);
      }
    }
    this.compositionFactory = new MiCompositionFactory(
      this.catalog.bus() as unknown as QueryBus,
    );
  }

  /**
   * MI `miCode` of «کابل NYY» stored as it is: هادی (مسی، قلع) and روکش
   * (PVC) unless `components` say otherwise, as `[componentId, ...materialIds]`.
   */
  mi(
    miCode = 'MI-100',
    components: string[][] = [
      [catalogIds.conductor, catalogIds.copper, catalogIds.tin],
      [catalogIds.sheath, catalogIds.pvc],
    ],
  ): ManufacturingInstruction {
    return this.mis.seed(
      ManufacturingInstruction.register({
        miCode: MiCode.fromString(miCode),
        standardLength: StandardLength.of(305),
        product: MiProduct.of(this.productId, 'کابل NYY', 'P-1'),
        components: components.map(([componentId, ...materialIds]) =>
          MiComponentLine.of(
            Identity.fromString(componentId),
            names[componentId],
            materialIds.map((materialId) =>
              MiMaterialLine.of(
                Identity.fromString(materialId),
                names[materialId],
              ),
            ),
          ),
        ),
      }),
    );
  }

  /** A standard BOM of `mi` stored as it is, every line weighing `grams`, registered at `at`. */
  standardBom(
    mi: ManufacturingInstruction,
    at: string,
    grams = 10,
  ): StandardBom {
    const previous = this.instant;
    this.instant = new Date(at);
    const standardBom = this.standardBoms.seed(
      StandardBom.register(
        {
          recipe: mi.recipe(),
          weights: mi.components().flatMap((component) =>
            component.materials().map((material) => ({
              componentId: component.componentId(),
              materialId: material.materialId(),
              weight: Weight.ofGrams(grams),
            })),
          ),
          active: true,
          description: undefined,
        },
        mi.reference(),
      ),
    );
    this.instant = previous;
    return standardBom;
  }

  /** `mi`'s dependents, as other modules' probes would answer. */
  inUse(
    reference: {
      type: 'ManufacturingInstruction' | 'StandardBom';
      id: Identity;
    },
    kind: 'order' | 'daily-bom' | 'standard-bom',
    name = 'ORD-1',
  ): void {
    this.probe.given({ type: reference.type, id: reference.id.asString() }, [
      { kind, name },
    ]);
  }
}
