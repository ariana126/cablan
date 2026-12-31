import { ExceptionMapper, ProblemDetail } from '@framework/infrastructure';
import { HttpStatus } from '@nestjs/common';
import { RuntimeException } from '@nestjs/core/errors/exceptions';
import {
  ComponentNameAlreadyExists,
  MaterialCodeAlreadyExists,
  MaterialImportEmpty,
  MaterialImportFileUnreadable,
  MaterialImportHasInvalidRows,
  MaterialImportNotFound,
  MaterialNameAlreadyExists,
  ProductAlreadyClassified,
  ProductAttributeNameTaken,
  ProductAttributeNotFound,
  ProductClassificationChangeUnconfirmed,
  ProductFamilyNameTaken,
  ProductFamilyNotFound,
  ProductFolderNotFound,
} from '@products/application/exceptions';
import { ClassificationInputInvalid } from '@products/domain/exceptions/classification-input-invalid.exception';
import { MaterialImportAlreadyReverted } from '@products/domain/exceptions/material-import-already-reverted.exception';
import { MaterialImportNotLatest } from '@products/domain/exceptions/material-import-not-latest.exception';
import { MaterialImportNotRevertible } from '@products/domain/exceptions/material-import-not-revertible.exception';
import { ProductAttributeValueMissing } from '@products/domain/exceptions/product-attribute-value-missing.exception';
import { ProductAttributeValueNameTaken } from '@products/domain/exceptions/product-attribute-value-name-taken.exception';
import { ProductAttributeValueNotAllowed } from '@products/domain/exceptions/product-attribute-value-not-allowed.exception';
import { ProductFamilyAttributeValuesMissing } from '@products/domain/exceptions/product-family-attribute-values-missing.exception';
import { ProductFamilyStructureIncomplete } from '@products/domain/exceptions/product-family-structure-incomplete.exception';
import { ProductFamilyStructureTooLarge } from '@products/domain/exceptions/product-family-structure-too-large.exception';
import { ProductFullNameEmpty } from '@products/domain/exceptions/product-full-name-empty.exception';
import { ProductFullNameTaken } from '@products/domain/exceptions/product-full-name-taken.exception';
import { ProductFullNamesClash } from '@products/domain/exceptions/product-full-names-clash.exception';
import { ProductTreeCodeTaken } from '@products/domain/exceptions/product-tree-code-taken.exception';
import { ProductTreeParentFull } from '@products/domain/exceptions/product-tree-parent-full.exception';
import { TemporaryProductRegistrationOff } from '@products/domain/exceptions/temporary-product-registration-off.exception';

import { deferredClashIn } from '../persistence/product-tree-unique-violation';

function conflict(
  typeUri: string,
  title: string,
  exception: Error,
  extensionMembers?: Record<string, unknown>,
): ProblemDetail {
  return new ProblemDetail(
    typeUri,
    title,
    HttpStatus.CONFLICT,
    exception.message,
    undefined,
    extensionMembers,
  );
}

/** The validation pipe's own 400, for a field only the domain can refuse. */
function invalidField(field: string, message: string): ProblemDetail {
  return new ProblemDetail(
    'validation-error',
    'Validation Error',
    HttpStatus.BAD_REQUEST,
    'One or more fields failed validation.',
    undefined,
    { errors: [{ field, message }] },
  );
}

// Maps the exceptions of the concepts this module owns. A duplicate
// material name or code, or a duplicate component name, is a 409: it
// conflicts with existing state. A product's composition left with ADR 0011:
// its exceptions are the MI's (`ManufacturingInstructionsExceptionMapper`).
// See src/modules/products/CLAUDE.md.
export class ProductsExceptionMapper implements ExceptionMapper {
  canMap(exception: unknown): boolean {
    return (
      exception instanceof MaterialNameAlreadyExists ||
      exception instanceof MaterialCodeAlreadyExists ||
      exception instanceof ComponentNameAlreadyExists ||
      exception instanceof MaterialImportFileUnreadable ||
      exception instanceof MaterialImportHasInvalidRows ||
      exception instanceof MaterialImportEmpty ||
      exception instanceof MaterialImportNotFound ||
      exception instanceof MaterialImportNotLatest ||
      exception instanceof MaterialImportAlreadyReverted ||
      exception instanceof MaterialImportNotRevertible ||
      ProductsExceptionMapper.classificationProblem(exception) !== null ||
      ProductsExceptionMapper.productTreeProblem(exception) !== null ||
      deferredClashIn(exception) !== null
    );
  }

  toProblemDetail(exception: unknown): ProblemDetail {
    // Some of the product tree's uniques are deferred: Postgres refuses a
    // clash only when the unit of work commits, outside every repository,
    // and it arrives here as the database's own error.
    const refusal =
      ProductsExceptionMapper.refusalAtCommit(exception) ?? exception;
    const problem =
      ProductsExceptionMapper.classificationProblem(refusal) ??
      ProductsExceptionMapper.productTreeProblem(refusal);
    if (problem !== null) {
      return problem;
    }
    switch (true) {
      case exception instanceof MaterialNameAlreadyExists: {
        return new ProblemDetail(
          'material-name-already-exists',
          'Material Name Already Exists',
          HttpStatus.CONFLICT,
          exception.message,
          undefined,
          { name: exception.materialName.asString() },
        );
      }

      case exception instanceof MaterialCodeAlreadyExists: {
        return new ProblemDetail(
          'material-code-already-exists',
          'Material Code Already Exists',
          HttpStatus.CONFLICT,
          exception.message,
          undefined,
          { code: exception.materialCode.asString() },
        );
      }

      case exception instanceof ComponentNameAlreadyExists: {
        return new ProblemDetail(
          'component-name-already-exists',
          'Component Name Already Exists',
          HttpStatus.CONFLICT,
          exception.message,
          undefined,
          { name: exception.componentName.asString() },
        );
      }

      // Importing materials (issue #74). A file or kept rows that can't be
      // applied are the request's own fault: 400s. Reverting conflicts with
      // later state — a later import, an earlier reversion, materials that
      // changed since: 409s.
      case exception instanceof MaterialImportFileUnreadable: {
        return new ProblemDetail(
          'material-import-file-unreadable',
          'Material Import File Unreadable',
          HttpStatus.BAD_REQUEST,
          exception.message,
        );
      }

      case exception instanceof MaterialImportHasInvalidRows: {
        return new ProblemDetail(
          'material-import-has-invalid-rows',
          'Material Import Has Invalid Rows',
          HttpStatus.BAD_REQUEST,
          exception.message,
          undefined,
          { rows: exception.rows },
        );
      }

      case exception instanceof MaterialImportEmpty: {
        return new ProblemDetail(
          'material-import-empty',
          'Material Import Empty',
          HttpStatus.BAD_REQUEST,
          exception.message,
        );
      }

      case exception instanceof MaterialImportNotFound: {
        return new ProblemDetail(
          'material-import-not-found',
          'Material Import Not Found',
          HttpStatus.NOT_FOUND,
          exception.message,
          undefined,
          { importId: exception.importId },
        );
      }

      case exception instanceof MaterialImportNotLatest: {
        return new ProblemDetail(
          'material-import-not-latest',
          'Material Import Not Latest',
          HttpStatus.CONFLICT,
          exception.message,
          undefined,
          { importId: exception.importId },
        );
      }

      case exception instanceof MaterialImportAlreadyReverted: {
        return new ProblemDetail(
          'material-import-already-reverted',
          'Material Import Already Reverted',
          HttpStatus.CONFLICT,
          exception.message,
          undefined,
          { importId: exception.importId },
        );
      }

      case exception instanceof MaterialImportNotRevertible: {
        return new ProblemDetail(
          'material-import-not-revertible',
          'Material Import Not Revertible',
          HttpStatus.CONFLICT,
          exception.message,
          undefined,
          { importId: exception.importId, reason: exception.reason },
        );
      }

      default: {
        throw new RuntimeException(
          `Unexpected exception type: ${String(exception)}`,
        );
      }
    }
  }

  private static refusalAtCommit(exception: unknown): Error | null {
    const clash = deferredClashIn(exception);
    if (clash === null) {
      return null;
    }
    return clash.taken === 'full-name'
      ? ProductFullNameTaken.of(clash.value)
      : ProductTreeCodeTaken.of(clash.value);
  }

  /** Families, attributes and what products have of them (issue #149). */
  private static classificationProblem(
    exception: unknown,
  ): ProblemDetail | null {
    switch (true) {
      case exception instanceof ClassificationInputInvalid: {
        return invalidField(exception.field, exception.message);
      }
      case exception instanceof ProductAttributeValueMissing: {
        return new ProblemDetail(
          'product-attribute-value-missing',
          'Product Attribute Value Missing',
          HttpStatus.BAD_REQUEST,
          exception.message,
          undefined,
          { attributeName: exception.attributeName },
        );
      }
      case exception instanceof ProductAttributeValueNotAllowed: {
        return new ProblemDetail(
          'product-attribute-value-not-allowed',
          'Product Attribute Value Not Allowed',
          HttpStatus.BAD_REQUEST,
          exception.message,
          undefined,
          {
            attributeName: exception.attributeName,
            valueName: exception.valueName,
          },
        );
      }
      case exception instanceof ProductFamilyNotFound: {
        return new ProblemDetail(
          'product-family-not-found',
          'Product Family Not Found',
          HttpStatus.NOT_FOUND,
          exception.message,
          undefined,
          { familyId: exception.familyId },
        );
      }
      case exception instanceof ProductAlreadyClassified: {
        return conflict(
          'product-already-classified',
          'Product Already Classified',
          exception,
          { productId: exception.productId },
        );
      }
      case exception instanceof ProductAttributeNotFound: {
        return new ProblemDetail(
          'product-attribute-not-found',
          'Product Attribute Not Found',
          HttpStatus.NOT_FOUND,
          exception.message,
          undefined,
          { attributeId: exception.attributeId },
        );
      }
      case exception instanceof ProductFamilyNameTaken: {
        return conflict(
          'product-family-name-taken',
          'Product Family Name Taken',
          exception,
          { name: exception.takenName },
        );
      }
      case exception instanceof ProductAttributeNameTaken: {
        return conflict(
          'product-attribute-name-taken',
          'Product Attribute Name Taken',
          exception,
          { name: exception.takenName },
        );
      }
      case exception instanceof ProductAttributeValueNameTaken: {
        return conflict(
          'product-attribute-value-name-taken',
          'Product Attribute Value Name Taken',
          exception,
          { name: exception.takenName },
        );
      }
      case exception instanceof ProductFullNamesClash: {
        return conflict(
          'product-full-names-clash',
          'Product Full Names Clash',
          exception,
          { products: exception.products },
        );
      }
      case exception instanceof ProductClassificationChangeUnconfirmed: {
        return conflict(
          'product-classification-change-unconfirmed',
          'Product Classification Change Unconfirmed',
          exception,
          { products: exception.products },
        );
      }
      case exception instanceof ProductFamilyAttributeValuesMissing: {
        return conflict(
          'product-family-attribute-values-missing',
          'Product Family Attribute Values Missing',
          exception,
          {
            attributeName: exception.attributeName,
            products: exception.products,
          },
        );
      }
      case exception instanceof ProductFamilyStructureIncomplete: {
        return conflict(
          'product-family-structure-incomplete',
          'Product Family Structure Incomplete',
          exception,
          { branches: exception.branches },
        );
      }
      case exception instanceof ProductFamilyStructureTooLarge: {
        return conflict(
          'product-family-structure-too-large',
          'Product Family Structure Too Large',
          exception,
        );
      }
      default: {
        return null;
      }
    }
  }

  /** The product tree's folders, codes and full names. */
  private static productTreeProblem(exception: unknown): ProblemDetail | null {
    switch (true) {
      // A manually named product's name is its full name: an empty one reads
      // as the validation pipe's refusal of the name.
      case exception instanceof ProductFullNameEmpty: {
        return invalidField('name', 'name should not be empty');
      }
      case exception instanceof ProductFolderNotFound: {
        return new ProblemDetail(
          'product-folder-not-found',
          'Product Folder Not Found',
          HttpStatus.NOT_FOUND,
          exception.message,
          undefined,
          { folderId: exception.folderId },
        );
      }
      case exception instanceof ProductTreeCodeTaken: {
        return conflict(
          'product-tree-code-taken',
          'Product Tree Code Taken',
          exception,
          { code: exception.code },
        );
      }
      // Issue #148: no code from 01 to 99 is left there.
      case exception instanceof ProductTreeParentFull: {
        return conflict(
          'product-tree-parent-full',
          'Product Tree Parent Full',
          exception,
          { folderId: exception.folderId },
        );
      }
      // Issue #152: the System Admin has it switched off.
      case exception instanceof TemporaryProductRegistrationOff: {
        return conflict(
          'temporary-product-registration-disabled',
          'Temporary Product Registration Disabled',
          exception,
        );
      }
      case exception instanceof ProductFullNameTaken: {
        return conflict(
          'product-full-name-taken',
          'Product Full Name Taken',
          exception,
          { fullName: exception.fullName },
        );
      }
      default: {
        return null;
      }
    }
  }
}
