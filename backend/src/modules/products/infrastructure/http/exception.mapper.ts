import { ExceptionMapper, ProblemDetail } from '@framework/infrastructure';
import { ForbiddenException, HttpStatus } from '@nestjs/common';
import { RuntimeException } from '@nestjs/core/errors/exceptions';
import {
  ComponentNameAlreadyExists,
  ComponentNotRegistered,
  MaterialCodeAlreadyExists,
  MaterialImportEmpty,
  MaterialImportFileUnreadable,
  MaterialImportHasInvalidRows,
  MaterialImportNotFound,
  MaterialNameAlreadyExists,
  MaterialNotRegistered,
  ProductComponentMustHaveAtLeastOneMaterial,
  ProductCompositionEntryNotFound,
  ProductFolderNotFound,
  ProductMoveNotPermitted,
  ProductMustHaveAtLeastOneComponent,
} from '@products/application/exceptions';
import { MaterialImportAlreadyReverted } from '@products/domain/exceptions/material-import-already-reverted.exception';
import { MaterialImportNotLatest } from '@products/domain/exceptions/material-import-not-latest.exception';
import { MaterialImportNotRevertible } from '@products/domain/exceptions/material-import-not-revertible.exception';
import { ProductCannotHaveChildren } from '@products/domain/exceptions/product-cannot-have-children.exception';
import { ProductCompositionDuplicateEntry } from '@products/domain/exceptions/product-composition-duplicate-entry.exception';
import { ProductCompositionEntryClaimedTwice } from '@products/domain/exceptions/product-composition-entry-claimed-twice.exception';
import { ProductFolderMoveIntoItself } from '@products/domain/exceptions/product-folder-move-into-itself.exception';
import { ProductFullNameEmpty } from '@products/domain/exceptions/product-full-name-empty.exception';
import { ProductFullNameTaken } from '@products/domain/exceptions/product-full-name-taken.exception';
import { ProductTreeCodeTaken } from '@products/domain/exceptions/product-tree-code-taken.exception';
import { ProductTreeNameTaken } from '@products/domain/exceptions/product-tree-name-taken.exception';

import { fullPathClashIn } from '../persistence/product-tree-unique-violation';

// Maps the exceptions of all three concepts this module owns. A duplicate
// material name or code, or a duplicate component name, is a 409: it conflicts with existing state. Every
// product-composition case is a 400: the request's own content is at fault.
// "Name-empty" needs no case here — `RegisterProductDto`/`UpdateProductDto`
// validate nested component/material names with class-validator before the
// factory ever builds a `ComponentName`/`MaterialName` from one, so an empty
// name is an ordinary 400 validation error, not a domain exception. See
// src/modules/products/CLAUDE.md.
export class ProductsExceptionMapper implements ExceptionMapper {
  canMap(exception: unknown): boolean {
    return (
      exception instanceof MaterialNameAlreadyExists ||
      exception instanceof MaterialCodeAlreadyExists ||
      exception instanceof ComponentNameAlreadyExists ||
      exception instanceof ProductMustHaveAtLeastOneComponent ||
      exception instanceof ProductComponentMustHaveAtLeastOneMaterial ||
      exception instanceof ProductCompositionEntryNotFound ||
      exception instanceof ComponentNotRegistered ||
      exception instanceof MaterialNotRegistered ||
      exception instanceof MaterialImportFileUnreadable ||
      exception instanceof MaterialImportHasInvalidRows ||
      exception instanceof MaterialImportEmpty ||
      exception instanceof MaterialImportNotFound ||
      exception instanceof MaterialImportNotLatest ||
      exception instanceof MaterialImportAlreadyReverted ||
      exception instanceof MaterialImportNotRevertible ||
      exception instanceof ProductCompositionDuplicateEntry ||
      exception instanceof ProductCompositionEntryClaimedTwice ||
      exception instanceof ProductFolderNotFound ||
      exception instanceof ProductMoveNotPermitted ||
      exception instanceof ProductFullNameEmpty ||
      exception instanceof ProductTreeNameTaken ||
      exception instanceof ProductTreeCodeTaken ||
      exception instanceof ProductFullNameTaken ||
      exception instanceof ProductCannotHaveChildren ||
      exception instanceof ProductFolderMoveIntoItself ||
      fullPathClashIn(exception) !== null
    );
  }

  toProblemDetail(exception: unknown): ProblemDetail {
    // The product tree's full-name uniques are deferred: Postgres refuses a
    // clash only when the unit of work commits, outside every repository,
    // and it arrives here as the database's own error.
    const clash = fullPathClashIn(exception);
    if (clash !== null) {
      const problem = ProductsExceptionMapper.productTreeProblem(
        clash.column === 'full_name'
          ? ProductFullNameTaken.of(clash.value)
          : ProductTreeCodeTaken.of(clash.value),
      );
      if (problem !== null) {
        return problem;
      }
    }
    const tree = ProductsExceptionMapper.productTreeProblem(exception);
    if (tree !== null) {
      return tree;
    }
    switch (true) {
      // Issue #141: `name` may be '' on the wire (a path-named product
      // without a closing phrase), so an empty full name is refused by the
      // domain — and reads as the validation pipe's refusal of the name.
      case exception instanceof ProductFullNameEmpty: {
        return new ProblemDetail(
          'validation-error',
          'Validation Error',
          HttpStatus.BAD_REQUEST,
          'One or more fields failed validation.',
          undefined,
          {
            errors: [{ field: 'name', message: 'name should not be empty' }],
          },
        );
      }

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

      case exception instanceof ProductMustHaveAtLeastOneComponent: {
        return new ProblemDetail(
          'product-must-have-at-least-one-component',
          'Product Must Have At Least One Component',
          HttpStatus.BAD_REQUEST,
          exception.message,
        );
      }

      case exception instanceof ProductComponentMustHaveAtLeastOneMaterial: {
        return new ProblemDetail(
          'product-component-must-have-at-least-one-material',
          'Product Component Must Have At Least One Material',
          HttpStatus.BAD_REQUEST,
          exception.message,
          undefined,
          { componentName: exception.componentName },
        );
      }

      case exception instanceof ProductCompositionEntryNotFound: {
        return new ProblemDetail(
          'product-composition-entry-not-found',
          'Product Composition Entry Not Found',
          HttpStatus.BAD_REQUEST,
          exception.message,
          undefined,
          { entryId: exception.entryId },
        );
      }

      case exception instanceof ComponentNotRegistered: {
        return new ProblemDetail(
          'component-not-registered',
          'Component Not Registered',
          HttpStatus.BAD_REQUEST,
          exception.message,
          undefined,
          { componentName: exception.componentName },
        );
      }

      case exception instanceof MaterialNotRegistered: {
        return new ProblemDetail(
          'material-not-registered',
          'Material Not Registered',
          HttpStatus.BAD_REQUEST,
          exception.message,
          undefined,
          { materialName: exception.materialName },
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

      // Issue #136: the System Admin's correction of a product's composition.
      case exception instanceof ProductCompositionDuplicateEntry: {
        return new ProblemDetail(
          'product-composition-duplicate-entry',
          'Product Composition Duplicate Entry',
          HttpStatus.BAD_REQUEST,
          exception.message,
          undefined,
          {
            componentName: exception.componentName,
            ...(exception.materialName !== null && {
              materialName: exception.materialName,
            }),
          },
        );
      }

      case exception instanceof ProductCompositionEntryClaimedTwice: {
        return new ProblemDetail(
          'product-composition-entry-claimed-twice',
          'Product Composition Entry Claimed Twice',
          HttpStatus.BAD_REQUEST,
          exception.message,
          undefined,
          { entryId: exception.entryId },
        );
      }

      default: {
        throw new RuntimeException(
          `Unexpected exception type: ${String(exception)}`,
        );
      }
    }
  }

  private static productTreeProblem(exception: unknown): ProblemDetail | null {
    switch (true) {
      // Issue #137: the same 403 as `RolesGuard`'s for a wrong role, since
      // moving a product is the System Admin's alone.
      case exception instanceof ProductMoveNotPermitted: {
        return ProblemDetail.fromHttpException(
          new ForbiddenException(
            'You do not have permission to perform this action',
          ),
        );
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
      case exception instanceof ProductTreeNameTaken: {
        return new ProblemDetail(
          'product-tree-name-taken',
          'Product Tree Name Taken',
          HttpStatus.CONFLICT,
          exception.message,
          undefined,
          { name: exception.takenName },
        );
      }
      case exception instanceof ProductTreeCodeTaken: {
        return new ProblemDetail(
          'product-tree-code-taken',
          'Product Tree Code Taken',
          HttpStatus.CONFLICT,
          exception.message,
          undefined,
          { code: exception.code },
        );
      }
      case exception instanceof ProductFullNameTaken: {
        return new ProblemDetail(
          'product-full-name-taken',
          'Product Full Name Taken',
          HttpStatus.CONFLICT,
          exception.message,
          undefined,
          { fullName: exception.fullName },
        );
      }
      case exception instanceof ProductCannotHaveChildren: {
        return new ProblemDetail(
          'product-cannot-have-children',
          'Product Cannot Have Children',
          HttpStatus.CONFLICT,
          exception.message,
          undefined,
          { productId: exception.productId },
        );
      }
      case exception instanceof ProductFolderMoveIntoItself: {
        return new ProblemDetail(
          'product-folder-move-into-itself',
          'Product Folder Move Into Itself',
          HttpStatus.CONFLICT,
          exception.message,
        );
      }
      default: {
        return null;
      }
    }
  }
}
