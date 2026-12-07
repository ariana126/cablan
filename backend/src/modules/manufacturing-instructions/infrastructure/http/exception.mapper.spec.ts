// Load the framework barrel first: the mapper reaches it, and the barrel's exception filter
// constructs this mapper, so entering from the mapper alone hits a load-order cycle.
import '@framework/infrastructure';

import { EntityNotFound, Identity } from '@framework/domain';
import {
  ManufacturingInstructionComponentMustHaveAtLeastOneMaterial,
  ManufacturingInstructionComponentNotFound,
  ManufacturingInstructionCompositionEntryNotFound,
  ManufacturingInstructionMaterialNotFound,
  ManufacturingInstructionMustHaveAtLeastOneComponent,
  ManufacturingInstructionProductNotFound,
  MiCodeAlreadyExists,
  StandardBomManufacturingInstructionNotFound,
  StandardWeightRequired,
} from '@manufacturing-instructions/application/exceptions';
import { MiCompositionDuplicateEntry } from '@manufacturing-instructions/domain/exceptions/mi-composition-duplicate-entry.exception';
import { MiCompositionEntryClaimedTwice } from '@manufacturing-instructions/domain/exceptions/mi-composition-entry-claimed-twice.exception';
import { StandardBomLineNotInMi } from '@manufacturing-instructions/domain/exceptions/standard-bom-line-not-in-mi.exception';
import { StandardBomManufacturingInstructionImmutable } from '@manufacturing-instructions/domain/exceptions/standard-bom-manufacturing-instruction-immutable.exception';
import { StandardBomWeightMissing } from '@manufacturing-instructions/domain/exceptions/standard-bom-weight-missing.exception';
import { StandardBomWeightRepeated } from '@manufacturing-instructions/domain/exceptions/standard-bom-weight-repeated.exception';
import { MiCode } from '@manufacturing-instructions/domain/value/mi-code.vo';
import { HttpStatus } from '@nestjs/common';

import { ManufacturingInstructionsExceptionMapper } from './exception.mapper';

const mapper = new ManufacturingInstructionsExceptionMapper();

// Pins the public Problem Details contract of this module's exceptions (ADR
// 0011's pinned contract), so that renaming the classes behind them cannot
// change what a client sees.
describe('ManufacturingInstructionsExceptionMapper', () => {
  it('maps an MI code another MI holds to a 409 with the MI code', () => {
    const problem = mapper.toProblemDetail(
      MiCodeAlreadyExists.withMiCode(MiCode.fromString('MI-1')),
    );

    expect(problem).toMatchObject({
      typeUri: 'mi-code-already-exists',
      status: HttpStatus.CONFLICT,
      extensionMembers: { miCode: 'MI-1' },
    });
  });

  it.each([
    [
      ManufacturingInstructionProductNotFound.withId('p-1'),
      'manufacturing-instruction-product-not-found',
      { productId: 'p-1' },
    ],
    [
      ManufacturingInstructionMustHaveAtLeastOneComponent.create(),
      'manufacturing-instruction-must-have-at-least-one-component',
      undefined,
    ],
    [
      ManufacturingInstructionComponentMustHaveAtLeastOneMaterial.forComponent(
        'c-1',
      ),
      'manufacturing-instruction-component-must-have-at-least-one-material',
      { componentId: 'c-1' },
    ],
    [
      ManufacturingInstructionComponentNotFound.withId('c-1'),
      'manufacturing-instruction-component-not-found',
      { componentId: 'c-1' },
    ],
    [
      ManufacturingInstructionMaterialNotFound.withId('m-1'),
      'manufacturing-instruction-material-not-found',
      { materialId: 'm-1' },
    ],
    [
      ManufacturingInstructionCompositionEntryNotFound.forComponent('c-1'),
      'manufacturing-instruction-composition-entry-not-found',
      { entryId: 'c-1' },
    ],
    [
      MiCompositionDuplicateEntry.forMaterial('مغزی', 'مس'),
      'mi-composition-duplicate-entry',
      { componentName: 'مغزی', materialName: 'مس' },
    ],
    [
      MiCompositionDuplicateEntry.forComponent('مغزی'),
      'mi-composition-duplicate-entry',
      { componentName: 'مغزی' },
    ],
    [
      MiCompositionEntryClaimedTwice.forComponent('c-1'),
      'mi-composition-entry-claimed-twice',
      { entryId: 'c-1' },
    ],
    [
      StandardBomManufacturingInstructionNotFound.withId('mi-1'),
      'standard-bom-manufacturing-instruction-not-found',
      { manufacturingInstructionId: 'mi-1' },
    ],
    [
      StandardBomManufacturingInstructionImmutable.of('sb-1', 'mi-2'),
      'standard-bom-manufacturing-instruction-immutable',
      { standardBomId: 'sb-1', manufacturingInstructionId: 'mi-2' },
    ],
    [
      StandardBomWeightMissing.of([
        { componentName: 'مغزی', materialName: 'مس' },
      ]),
      'standard-bom-weight-missing',
      { missing: [{ componentName: 'مغزی', materialName: 'مس' }] },
    ],
    [
      StandardBomLineNotInMi.of('c-1', 'm-1'),
      'standard-bom-line-not-in-mi',
      { componentId: 'c-1', materialId: 'm-1' },
    ],
    [
      StandardBomWeightRepeated.of('c-1', 'm-1'),
      'standard-bom-weight-repeated',
      { componentId: 'c-1', materialId: 'm-1' },
    ],
  ])(
    'maps %p to a 400 %s carrying what the request got wrong',
    (exception, typeUri, extensionMembers) => {
      expect(mapper.canMap(exception)).toBe(true);
      const problem = mapper.toProblemDetail(exception);
      expect({
        typeUri: problem.typeUri,
        status: problem.status,
        extensionMembers: problem.extensionMembers,
      }).toEqual({ typeUri, status: HttpStatus.BAD_REQUEST, extensionMembers });
    },
  );

  // Issue #136.
  it('maps a missing standard weight to a 400 listing what is missing', () => {
    const missing = {
      standardBomId: 'sb-1',
      registeredAt: '2026-11-01T08:00:00.000Z',
      componentName: 'مغزی',
      materialName: 'قلع',
    };

    const problem = mapper.toProblemDetail(
      StandardWeightRequired.of([missing], []),
    );

    expect(problem).toMatchObject({
      typeUri: 'standard-weight-required',
      status: HttpStatus.BAD_REQUEST,
    });
    expect(problem.extensionMembers).toEqual({ missing: [missing] });
  });

  it('adds the unknown standard BOMs to a missing standard weight only when there are some', () => {
    const problem = mapper.toProblemDetail(
      StandardWeightRequired.of([], ['sb-999']),
    );

    expect(problem.extensionMembers).toEqual({
      missing: [],
      unknownStandardBomIds: ['sb-999'],
    });
  });

  it('leaves an unrelated error to the other mappers', () => {
    expect(mapper.canMap(EntityNotFound.withId(Identity.fromString('x')))).toBe(
      false,
    );
  });
});
