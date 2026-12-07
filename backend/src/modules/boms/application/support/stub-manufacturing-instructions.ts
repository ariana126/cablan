import { ImmediateUnitOfWork } from '@framework/application/support/immediate-unit-of-work';
import { EntityNotFound, Identity, toAsciiDigits } from '@framework/domain';

import { StubQueryBus } from './stub-query-bus';

/** An MI as `manufacturing-instructions` answers for its MI code. */
export interface StubMi {
  readonly id: string;
  readonly miCode: string;
  readonly productId: string;
  readonly productName: string;
  readonly productCode?: string | null;
  readonly standardLength?: number;
  /** Its current standard BOM — `null` (the default) while it has none. */
  readonly currentStandardBomId?: string | null;
  readonly components?: readonly {
    readonly componentId: string;
    readonly name: string;
    readonly materials: readonly {
      readonly materialId: string;
      readonly name: string;
    }[];
  }[];
}

/** A standard BOM's weighed composition, as `manufacturing-instructions` answers for its id. */
export interface StubStandardBomDetail {
  readonly standardBomId: string;
  readonly manufacturingInstructionId?: string;
  readonly components: readonly {
    readonly componentId: string;
    readonly name?: string;
    readonly materials: readonly {
      readonly materialId: string;
      readonly name?: string;
      readonly weight: number;
    }[];
  }[];
}

// The queries `boms` dispatches, by name: this support file may not import
// `manufacturing-instructions`.
const BY_MI_CODE_QUERY = 'GetManufacturingInstructionByMiCodeQuery';
const STANDARD_BOM_DETAIL_QUERY = 'GetStandardBomDetailQuery';

/**
 * Answers every by-MI-code query on `queryBus` from `mis`, the code read with
 * English digits as the real query does — an unknown code is its
 * `EntityNotFound`. The answer has the shape of
 * `ManufacturingInstructionReadModel`. Given the handler's `unitOfWork`, a
 * query asking for the MI `FOR SHARE` outside it is refused, as a lock
 * outside one would hold nothing.
 */
export function stubManufacturingInstructions(
  queryBus: StubQueryBus,
  mis: readonly StubMi[],
  unitOfWork?: ImmediateUnitOfWork,
): void {
  queryBus.answerWith(BY_MI_CODE_QUERY, (query) => {
    const { forShare } = query as { forShare?: boolean };
    if (forShare === true && unitOfWork !== undefined && !unitOfWork.isOpen()) {
      throw new Error('An MI read FOR SHARE outside a unit of work');
    }
    const miCode = toAsciiDigits((query as { miCode: string }).miCode);
    const found = mis.find((mi) => mi.miCode === miCode);
    if (found === undefined) {
      throw EntityNotFound.withId(Identity.fromString(miCode));
    }
    return {
      standardLength: 305,
      productCode: null,
      components: [],
      currentStandardBomId: null,
      standardBomCount: found.currentStandardBomId ? 1 : 0,
      ...found,
    };
  });
}

/**
 * Answers every standard-BOM detail query on `queryBus` from `details`, by
 * the standard BOM's id — an unknown one is its `EntityNotFound`. The answer
 * has the shape of `StandardBomDetail`.
 */
export function stubStandardBomDetails(
  queryBus: StubQueryBus,
  details: readonly StubStandardBomDetail[],
): void {
  queryBus.answerWith(STANDARD_BOM_DETAIL_QUERY, (query) => {
    const id = (query as { standardBomId: string }).standardBomId;
    const found = details.find((detail) => detail.standardBomId === id);
    if (found === undefined) {
      throw EntityNotFound.withId(Identity.fromString(id));
    }
    const components = found.components.map((component) => ({
      ...component,
      name: component.name ?? component.componentId,
      materials: component.materials.map((material) => ({
        ...material,
        name: material.name ?? material.materialId,
      })),
    }));
    return {
      manufacturingInstructionId: 'mi',
      ...found,
      components,
      totalWeight: components
        .flatMap((component) => component.materials)
        .reduce((sum, material) => sum + material.weight, 0),
    };
  });
}
