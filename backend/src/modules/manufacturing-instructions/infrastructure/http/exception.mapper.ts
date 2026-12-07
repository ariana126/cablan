import { ExceptionMapper, ProblemDetail } from '@framework/infrastructure';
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
import { HttpStatus } from '@nestjs/common';
import { RuntimeException } from '@nestjs/core/errors/exceptions';

const MAPPED = [
  MiCodeAlreadyExists,
  ManufacturingInstructionProductNotFound,
  ManufacturingInstructionMustHaveAtLeastOneComponent,
  ManufacturingInstructionComponentMustHaveAtLeastOneMaterial,
  ManufacturingInstructionComponentNotFound,
  ManufacturingInstructionMaterialNotFound,
  ManufacturingInstructionCompositionEntryNotFound,
  MiCompositionDuplicateEntry,
  MiCompositionEntryClaimedTwice,
  StandardWeightRequired,
  StandardBomManufacturingInstructionNotFound,
  StandardBomManufacturingInstructionImmutable,
  StandardBomWeightMissing,
  StandardBomLineNotInMi,
  StandardBomWeightRepeated,
] as const;

/**
 * The MI's and the standard BOM's problems (ADR 0011). An MI code another MI
 * holds is a 409: it conflicts with existing state. Everything else is a
 * 400: the request's own content is at fault — an unknown product, catalog
 * entry or MI named in the body, a composition the MI cannot hold, weights
 * that do not weigh exactly the MI's lines.
 */
export class ManufacturingInstructionsExceptionMapper implements ExceptionMapper {
  canMap(exception: unknown): boolean {
    return MAPPED.some((type) => exception instanceof type);
  }

  toProblemDetail(exception: unknown): ProblemDetail {
    switch (true) {
      case exception instanceof MiCodeAlreadyExists: {
        return new ProblemDetail(
          'mi-code-already-exists',
          'MI Code Already Exists',
          HttpStatus.CONFLICT,
          exception.message,
          undefined,
          { miCode: exception.miCode.asString() },
        );
      }

      case exception instanceof ManufacturingInstructionProductNotFound: {
        return badRequest(
          'manufacturing-instruction-product-not-found',
          'Manufacturing Instruction Product Not Found',
          exception.message,
          { productId: exception.productId },
        );
      }

      case exception instanceof
        ManufacturingInstructionMustHaveAtLeastOneComponent: {
        return badRequest(
          'manufacturing-instruction-must-have-at-least-one-component',
          'Manufacturing Instruction Must Have At Least One Component',
          exception.message,
        );
      }

      case exception instanceof
        ManufacturingInstructionComponentMustHaveAtLeastOneMaterial: {
        return badRequest(
          'manufacturing-instruction-component-must-have-at-least-one-material',
          'Manufacturing Instruction Component Must Have At Least One Material',
          exception.message,
          { componentId: exception.componentId },
        );
      }

      case exception instanceof ManufacturingInstructionComponentNotFound: {
        return badRequest(
          'manufacturing-instruction-component-not-found',
          'Manufacturing Instruction Component Not Found',
          exception.message,
          { componentId: exception.componentId },
        );
      }

      case exception instanceof ManufacturingInstructionMaterialNotFound: {
        return badRequest(
          'manufacturing-instruction-material-not-found',
          'Manufacturing Instruction Material Not Found',
          exception.message,
          { materialId: exception.materialId },
        );
      }

      case exception instanceof
        ManufacturingInstructionCompositionEntryNotFound: {
        return badRequest(
          'manufacturing-instruction-composition-entry-not-found',
          'Manufacturing Instruction Composition Entry Not Found',
          exception.message,
          { entryId: exception.entryId },
        );
      }

      // Issue #136: the System Admin's correction of an MI's composition.
      case exception instanceof MiCompositionDuplicateEntry: {
        return badRequest(
          'mi-composition-duplicate-entry',
          'MI Composition Duplicate Entry',
          exception.message,
          {
            componentName: exception.componentName,
            ...(exception.materialName !== null && {
              materialName: exception.materialName,
            }),
          },
        );
      }

      case exception instanceof MiCompositionEntryClaimedTwice: {
        return badRequest(
          'mi-composition-entry-claimed-twice',
          'MI Composition Entry Claimed Twice',
          exception.message,
          { entryId: exception.entryId },
        );
      }

      case exception instanceof StandardWeightRequired: {
        return badRequest(
          'standard-weight-required',
          'Standard Weight Required',
          exception.message,
          {
            missing: exception.missing,
            ...(exception.unknownStandardBomIds.length > 0 && {
              unknownStandardBomIds: exception.unknownStandardBomIds,
            }),
          },
        );
      }

      case exception instanceof StandardBomManufacturingInstructionNotFound: {
        return badRequest(
          'standard-bom-manufacturing-instruction-not-found',
          'Standard BOM Manufacturing Instruction Not Found',
          exception.message,
          { manufacturingInstructionId: exception.manufacturingInstructionId },
        );
      }

      case exception instanceof StandardBomManufacturingInstructionImmutable: {
        return badRequest(
          'standard-bom-manufacturing-instruction-immutable',
          'Standard BOM Manufacturing Instruction Immutable',
          exception.message,
          {
            standardBomId: exception.standardBomId,
            manufacturingInstructionId: exception.manufacturingInstructionId,
          },
        );
      }

      case exception instanceof StandardBomWeightMissing: {
        return badRequest(
          'standard-bom-weight-missing',
          'Standard BOM Weight Missing',
          exception.message,
          { missing: exception.missing },
        );
      }

      case exception instanceof StandardBomLineNotInMi: {
        return badRequest(
          'standard-bom-line-not-in-mi',
          'Standard BOM Line Not In MI',
          exception.message,
          {
            componentId: exception.componentId,
            materialId: exception.materialId,
          },
        );
      }

      case exception instanceof StandardBomWeightRepeated: {
        return badRequest(
          'standard-bom-weight-repeated',
          'Standard BOM Weight Repeated',
          exception.message,
          {
            componentId: exception.componentId,
            materialId: exception.materialId,
          },
        );
      }

      default: {
        throw new RuntimeException(
          `Unexpected exception type: ${String(exception)}`,
        );
      }
    }
  }
}

function badRequest(
  type: string,
  title: string,
  detail: string,
  extensions?: Record<string, unknown>,
): ProblemDetail {
  return new ProblemDetail(
    type,
    title,
    HttpStatus.BAD_REQUEST,
    detail,
    undefined,
    extensions,
  );
}
