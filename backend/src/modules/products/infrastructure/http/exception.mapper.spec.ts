// Loaded first, for its side effect: the framework barrel pulls in
// `HttpExceptionFilter`, which instantiates every module's mapper. Entering that
// cycle from the mapper under test instead leaves `ProductsExceptionMapper`
// still undefined when the filter reaches it.
import '@framework/infrastructure';

import { Identity } from '@framework/domain';
import { ExceptionMapper, ProblemDetail } from '@framework/infrastructure';
import { ForbiddenException, HttpStatus } from '@nestjs/common';
import { Prisma } from '@prisma/client';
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
import { ComponentName } from '@products/domain/value/component-name.vo';
import { MaterialCode } from '@products/domain/value/material-code.vo';
import { MaterialName } from '@products/domain/value/material-name.vo';

import { ProductsExceptionMapper } from './exception.mapper';

// Pins the public Problem Details contract of every exception that materials,
// components and products map. It was written against the three separate
// mappers before they were merged, and its assertions have not changed since.
// `HttpExceptionFilter` asks the mappers in turn, so each exception must be
// claimed by exactly one of them.
const mappers: ExceptionMapper[] = [new ProductsExceptionMapper()];

function problemFor(exception: unknown): ProblemDetail {
  const claiming = mappers.filter((mapper) => mapper.canMap(exception));
  if (claiming.length !== 1) {
    throw new Error(
      `Expected exactly one mapper to claim ${String(exception)}, got ${claiming.length}`,
    );
  }
  return claiming[0].toProblemDetail(exception);
}

describe('Problem Details for materials, components and products', () => {
  it('maps a duplicate material name to a 409 carrying the name', () => {
    const problem = problemFor(
      MaterialNameAlreadyExists.withName(MaterialName.fromString('Steel Rod')),
    );

    expect({ ...problem }).toStrictEqual({
      typeUri: 'material-name-already-exists',
      title: 'Material Name Already Exists',
      status: HttpStatus.CONFLICT,
      detail: 'A material already exists with name Steel Rod',
      instance: undefined,
      extensionMembers: { name: 'Steel Rod' },
    });
  });

  it('maps a duplicate material code to a 409 carrying the code', () => {
    const problem = problemFor(
      MaterialCodeAlreadyExists.withCode(MaterialCode.fromString('RM-001')),
    );

    expect({ ...problem }).toStrictEqual({
      typeUri: 'material-code-already-exists',
      title: 'Material Code Already Exists',
      status: HttpStatus.CONFLICT,
      detail: 'A material already exists with code RM-001',
      instance: undefined,
      extensionMembers: { code: 'RM-001' },
    });
  });

  it('maps a duplicate component name to a 409 carrying the name', () => {
    const problem = problemFor(
      ComponentNameAlreadyExists.withName(ComponentName.fromString('Bolt')),
    );

    expect({ ...problem }).toStrictEqual({
      typeUri: 'component-name-already-exists',
      title: 'Component Name Already Exists',
      status: HttpStatus.CONFLICT,
      detail: 'A component already exists with name Bolt',
      instance: undefined,
      extensionMembers: { name: 'Bolt' },
    });
  });

  // Issue #141: the request's empty name, read as the validation pipe reads
  // one.
  it('maps an empty full name to a 400 validation error on the name', () => {
    const problem = problemFor(ProductFullNameEmpty.create());

    expect({ ...problem }).toStrictEqual({
      typeUri: 'validation-error',
      title: 'Validation Error',
      status: HttpStatus.BAD_REQUEST,
      detail: 'One or more fields failed validation.',
      instance: undefined,
      extensionMembers: {
        errors: [{ field: 'name', message: 'name should not be empty' }],
      },
    });
  });

  it('maps a product without components to a 400 with no extension members', () => {
    const problem = problemFor(ProductMustHaveAtLeastOneComponent.create());

    expect({ ...problem }).toStrictEqual({
      typeUri: 'product-must-have-at-least-one-component',
      title: 'Product Must Have At Least One Component',
      status: HttpStatus.BAD_REQUEST,
      detail: 'A product must have at least one component',
      instance: undefined,
      extensionMembers: undefined,
    });
  });

  it('maps a component without materials to a 400 carrying the component name', () => {
    const problem = problemFor(
      ProductComponentMustHaveAtLeastOneMaterial.forComponent('Bolt'),
    );

    expect({ ...problem }).toStrictEqual({
      typeUri: 'product-component-must-have-at-least-one-material',
      title: 'Product Component Must Have At Least One Material',
      status: HttpStatus.BAD_REQUEST,
      detail: 'Component Bolt must have at least one material',
      instance: undefined,
      extensionMembers: { componentName: 'Bolt' },
    });
  });

  it('maps an unknown component entry to a 400 carrying the entry id', () => {
    const problem = problemFor(
      ProductCompositionEntryNotFound.forComponent('c-1'),
    );

    expect({ ...problem }).toStrictEqual({
      typeUri: 'product-composition-entry-not-found',
      title: 'Product Composition Entry Not Found',
      status: HttpStatus.BAD_REQUEST,
      detail:
        "No component with id c-1 exists in this product's current composition",
      instance: undefined,
      extensionMembers: { entryId: 'c-1' },
    });
  });

  it('maps an unknown material entry to a 400 carrying the entry id', () => {
    const problem = problemFor(
      ProductCompositionEntryNotFound.forMaterial('m-1'),
    );

    expect({ ...problem }).toStrictEqual({
      typeUri: 'product-composition-entry-not-found',
      title: 'Product Composition Entry Not Found',
      status: HttpStatus.BAD_REQUEST,
      detail:
        "No material with id m-1 exists in this product's current composition",
      instance: undefined,
      extensionMembers: { entryId: 'm-1' },
    });
  });

  it('maps an unregistered component name to a 400 carrying the name', () => {
    const problem = problemFor(ComponentNotRegistered.withName('Bolt'));

    expect({ ...problem }).toStrictEqual({
      typeUri: 'component-not-registered',
      title: 'Component Not Registered',
      status: HttpStatus.BAD_REQUEST,
      detail: 'No component named "Bolt" is registered',
      instance: undefined,
      extensionMembers: { componentName: 'Bolt' },
    });
  });

  it('maps an unregistered material name to a 400 carrying the name', () => {
    const problem = problemFor(MaterialNotRegistered.withName('Steel Rod'));

    expect({ ...problem }).toStrictEqual({
      typeUri: 'material-not-registered',
      title: 'Material Not Registered',
      status: HttpStatus.BAD_REQUEST,
      detail: 'No material named "Steel Rod" is registered',
      instance: undefined,
      extensionMembers: { materialName: 'Steel Rod' },
    });
  });

  it('maps an unreadable import file to a 400', () => {
    const problem = problemFor(MaterialImportFileUnreadable.withoutHeaderRow());

    expect({ ...problem }).toStrictEqual({
      typeUri: 'material-import-file-unreadable',
      title: 'Material Import File Unreadable',
      status: HttpStatus.BAD_REQUEST,
      detail:
        'No row of the spreadsheet holds both the «کد کالا» and «نام کالا» headers',
      instance: undefined,
      extensionMembers: undefined,
    });
  });

  it('maps an import with invalid rows to a 400 listing the rows', () => {
    const problem = problemFor(
      MaterialImportHasInvalidRows.withRows([
        { row: 4, name: 'مسی', code: 'B-1', errors: ['code-taken'] },
      ]),
    );

    expect({ ...problem }).toStrictEqual({
      typeUri: 'material-import-has-invalid-rows',
      title: 'Material Import Has Invalid Rows',
      status: HttpStatus.BAD_REQUEST,
      detail: '1 row(s) of the material import cannot be applied',
      instance: undefined,
      extensionMembers: {
        rows: [{ row: 4, name: 'مسی', code: 'B-1', errors: ['code-taken'] }],
      },
    });
  });

  it('maps an import that changes nothing to a 400', () => {
    const problem = problemFor(MaterialImportEmpty.create());

    expect({ ...problem }).toStrictEqual({
      typeUri: 'material-import-empty',
      title: 'Material Import Empty',
      status: HttpStatus.BAD_REQUEST,
      detail: 'The material import changes no material',
      instance: undefined,
      extensionMembers: undefined,
    });
  });

  it('maps an unknown import to a 404 carrying its id', () => {
    const problem = problemFor(
      MaterialImportNotFound.withId(Identity.fromString('import-1')),
    );

    expect({ ...problem }).toStrictEqual({
      typeUri: 'material-import-not-found',
      title: 'Material Import Not Found',
      status: HttpStatus.NOT_FOUND,
      detail: 'No material import exists with id import-1',
      instance: undefined,
      extensionMembers: { importId: 'import-1' },
    });
  });

  it('maps reverting an import that is not the latest to a 409 carrying its id', () => {
    const problem = problemFor(MaterialImportNotLatest.withId('import-1'));

    expect({ ...problem }).toStrictEqual({
      typeUri: 'material-import-not-latest',
      title: 'Material Import Not Latest',
      status: HttpStatus.CONFLICT,
      detail:
        'Material import import-1 is not the latest import still in place',
      instance: undefined,
      extensionMembers: { importId: 'import-1' },
    });
  });

  it('maps reverting an import already reverted to a 409 carrying its id', () => {
    const problem = problemFor(
      MaterialImportAlreadyReverted.withId('import-1'),
    );

    expect({ ...problem }).toStrictEqual({
      typeUri: 'material-import-already-reverted',
      title: 'Material Import Already Reverted',
      status: HttpStatus.CONFLICT,
      detail: 'Material import import-1 has already been reverted',
      instance: undefined,
      extensionMembers: { importId: 'import-1' },
    });
  });

  it('maps an import no longer revertible to a 409 carrying its id and the reason', () => {
    const problem = problemFor(
      MaterialImportNotRevertible.because(
        'import-1',
        'material-in-use',
        'a material it registered is used by a product',
      ),
    );

    expect({ ...problem }).toStrictEqual({
      typeUri: 'material-import-not-revertible',
      title: 'Material Import Not Revertible',
      status: HttpStatus.CONFLICT,
      detail:
        'Material import import-1 can no longer be reverted: a material it registered is used by a product',
      instance: undefined,
      extensionMembers: { importId: 'import-1', reason: 'material-in-use' },
    });
  });

  // Issue #136.
  it('maps a correction holding a material twice in a component to a 400 naming both', () => {
    expect(
      problemFor(ProductCompositionDuplicateEntry.forMaterial('مغزی', 'مس')),
    ).toMatchObject({
      typeUri: 'product-composition-duplicate-entry',
      title: 'Product Composition Duplicate Entry',
      status: HttpStatus.BAD_REQUEST,
      extensionMembers: { componentName: 'مغزی', materialName: 'مس' },
    });
  });

  it('maps a correction holding a component twice to a 400 naming it alone', () => {
    expect(
      problemFor(ProductCompositionDuplicateEntry.forComponent('مغزی'))
        .extensionMembers,
    ).toEqual({ componentName: 'مغزی' });
  });

  it('maps a correction claiming one current line twice to a 400 naming it', () => {
    expect(
      problemFor(ProductCompositionEntryClaimedTwice.forMaterial('copper-id')),
    ).toMatchObject({
      typeUri: 'product-composition-entry-claimed-twice',
      title: 'Product Composition Entry Claimed Twice',
      status: HttpStatus.BAD_REQUEST,
      extensionMembers: { entryId: 'copper-id' },
    });
  });

  // The product tree.
  it('maps an unknown folder to a 404 carrying its id', () => {
    expect({
      ...problemFor(ProductFolderNotFound.withId('f-1')),
    }).toMatchObject({
      typeUri: 'product-folder-not-found',
      title: 'Product Folder Not Found',
      status: HttpStatus.NOT_FOUND,
      extensionMembers: { folderId: 'f-1' },
    });
  });

  // Issue #137: read exactly as `RolesGuard`'s refusal of a wrong role.
  it("maps a product move by anyone but the System Admin to the roles guard's 403", () => {
    expect(
      problemFor(ProductMoveNotPermitted.of('p-1')).asResponseBody(),
    ).toEqual(
      ProblemDetail.fromHttpException(
        new ForbiddenException(
          'You do not have permission to perform this action',
        ),
      ).asResponseBody(),
    );
  });

  it.each([
    [ProductTreeNameTaken.of('مس'), 'product-tree-name-taken', { name: 'مس' }],
    [ProductTreeCodeTaken.of('4'), 'product-tree-code-taken', { code: '4' }],
    [
      ProductFullNameTaken.of('شبکه UTP مس'),
      'product-full-name-taken',
      { fullName: 'شبکه UTP مس' },
    ],
    [
      ProductCannotHaveChildren.of('p-1'),
      'product-cannot-have-children',
      { productId: 'p-1' },
    ],
  ])('maps %s to a 409 %s', (exception, typeUri, extensionMembers) => {
    expect(problemFor(exception)).toMatchObject({
      typeUri,
      status: HttpStatus.CONFLICT,
      extensionMembers,
    });
  });

  it('maps a move into the folder itself to a 409 with no extension members', () => {
    const problem = problemFor(ProductFolderMoveIntoItself.of('f-1'));

    expect(problem).toMatchObject({
      typeUri: 'product-folder-move-into-itself',
      title: 'Product Folder Move Into Itself',
      status: HttpStatus.CONFLICT,
    });
    expect(problem.extensionMembers).toBeUndefined();
  });

  // The full-name uniques are deferred: Postgres refuses them at commit,
  // outside any repository, so the clash reaches the mapper as it comes.
  it('maps a commit-time clash on the full name, read from its detail, to the 409 product-full-name-taken', () => {
    const atCommit = Object.assign(
      new Error(
        'duplicate key value violates unique constraint "product_full_name_key"',
      ),
      { detail: 'Key (full_name)=(شبکه UTP مس) already exists.' },
    );

    expect(problemFor(atCommit)).toMatchObject({
      typeUri: 'product-full-name-taken',
      status: HttpStatus.CONFLICT,
      extensionMembers: { fullName: 'شبکه UTP مس' },
    });
  });

  it('maps a P2002 naming the full-name column, its cause carrying the detail, the same way', () => {
    const p2002 = new Prisma.PrismaClientKnownRequestError(
      'Unique constraint failed',
      {
        code: 'P2002',
        clientVersion: 'test',
        meta: {
          driverAdapterError: {
            cause: { constraint: { fields: ['full_name'] } },
          },
        },
      },
    );
    Object.assign(p2002, {
      cause: { detail: 'Key (full_name)=(کابل NYY) already exists.' },
    });

    expect(problemFor(p2002)).toMatchObject({
      typeUri: 'product-full-name-taken',
      extensionMembers: { fullName: 'کابل NYY' },
    });
  });

  it('maps a commit-time clash on the full code to the 409 product-tree-code-taken', () => {
    const atCommit = new Error(
      'duplicate key value violates unique constraint "product_full_code_key"',
    );

    expect(problemFor(atCommit)).toMatchObject({
      typeUri: 'product-tree-code-taken',
      status: HttpStatus.CONFLICT,
    });
  });

  it('leaves an unrelated error to the other mappers', () => {
    expect(mappers.some((mapper) => mapper.canMap(new Error('other')))).toBe(
      false,
    );
  });
});
