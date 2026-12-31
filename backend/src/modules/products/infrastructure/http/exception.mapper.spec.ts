// Loaded first, for its side effect: the framework barrel pulls in
// `HttpExceptionFilter`, which instantiates every module's mapper. Entering that
// cycle from the mapper under test instead leaves `ProductsExceptionMapper`
// still undefined when the filter reaches it.
import '@framework/infrastructure';

import { Identity } from '@framework/domain';
import { ExceptionMapper, ProblemDetail } from '@framework/infrastructure';
import { HttpStatus } from '@nestjs/common';
import { Prisma } from '@prisma/client';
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

const AFFECTED = {
  id: 'p-1',
  fullName: 'کابل شبکه مس',
  newFullName: 'کابل شبکه مسی',
  fullCode: '01/01/01',
  newFullCode: '01/01/01',
  path: ['کابل شبکه', 'مس'],
  newPath: ['کابل شبکه', 'مسی'],
  inUse: true,
};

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
  // The product tree.
  it('maps a temporary product refused while that is off to a 409', () => {
    const problem = problemFor(TemporaryProductRegistrationOff.create());

    expect({ ...problem }).toMatchObject({
      typeUri: 'temporary-product-registration-disabled',
      title: 'Temporary Product Registration Disabled',
      status: HttpStatus.CONFLICT,
    });
    expect(problem.extensionMembers).toBeUndefined();
  });

  it('maps a product that already has a family to a 409 carrying its id', () => {
    expect({
      ...problemFor(ProductAlreadyClassified.of('p-1')),
    }).toMatchObject({
      typeUri: 'product-already-classified',
      title: 'Product Already Classified',
      status: HttpStatus.CONFLICT,
      extensionMembers: { productId: 'p-1' },
    });
  });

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

  it.each([
    [ProductTreeCodeTaken.of('04'), 'product-tree-code-taken', { code: '04' }],
    // Issue #148: all 99 codes taken, in a folder or at the root.
    [
      ProductTreeParentFull.of('f-1'),
      'product-tree-parent-full',
      { folderId: 'f-1' },
    ],
    [
      ProductTreeParentFull.of(null),
      'product-tree-parent-full',
      { folderId: null },
    ],
    [
      ProductFullNameTaken.of('شبکه UTP مس'),
      'product-full-name-taken',
      { fullName: 'شبکه UTP مس' },
    ],
    [
      ProductFullNamesClash.of(['کابل مس', 'کابل CCA']),
      'product-full-names-clash',
      { products: ['کابل مس', 'کابل CCA'] },
    ],
    [
      ProductClassificationChangeUnconfirmed.of([AFFECTED]),
      'product-classification-change-unconfirmed',
      { products: [AFFECTED] },
    ],
    [
      ProductFamilyNameTaken.of('کابل شبکه'),
      'product-family-name-taken',
      { name: 'کابل شبکه' },
    ],
    [
      ProductAttributeNameTaken.of('مارک'),
      'product-attribute-name-taken',
      { name: 'مارک' },
    ],
    [
      ProductAttributeValueNameTaken.of('مس'),
      'product-attribute-value-name-taken',
      { name: 'مس' },
    ],
    [
      ProductFamilyAttributeValuesMissing.of('مارک', ['کابل مس']),
      'product-family-attribute-values-missing',
      { attributeName: 'مارک', products: ['کابل مس'] },
    ],
    [
      ProductFamilyStructureIncomplete.at(['مس › 0.52']),
      'product-family-structure-incomplete',
      { branches: ['مس › 0.52'] },
    ],
    [
      ProductFamilyStructureTooLarge.over(200_000),
      'product-family-structure-too-large',
      undefined,
    ],
  ])('maps %s to a 409 %s', (exception, typeUri, extensionMembers) => {
    expect(problemFor(exception)).toMatchObject({
      typeUri,
      status: HttpStatus.CONFLICT,
      extensionMembers,
    });
  });

  it.each([
    [
      ProductFamilyNotFound.withId('fam-1'),
      'product-family-not-found',
      { familyId: 'fam-1' },
    ],
    [
      ProductAttributeNotFound.withId('a-1'),
      'product-attribute-not-found',
      { attributeId: 'a-1' },
    ],
  ])('maps %s to a 404 %s', (exception, typeUri, extensionMembers) => {
    expect(problemFor(exception)).toMatchObject({
      typeUri,
      status: HttpStatus.NOT_FOUND,
      extensionMembers,
    });
  });

  it.each([
    [
      ProductAttributeValueMissing.of('مارک'),
      'product-attribute-value-missing',
      { attributeName: 'مارک' },
    ],
    [
      ProductAttributeValueNotAllowed.of('مقطع هادی', '0.60'),
      'product-attribute-value-not-allowed',
      { attributeName: 'مقطع هادی', valueName: '0.60' },
    ],
    [
      ClassificationInputInvalid.on('treeOrder', 'Each only once'),
      'validation-error',
      { errors: [{ field: 'treeOrder', message: 'Each only once' }] },
    ],
  ])('maps %s to a 400 %s', (exception, typeUri, extensionMembers) => {
    expect(problemFor(exception)).toMatchObject({
      typeUri,
      status: HttpStatus.BAD_REQUEST,
      extensionMembers,
    });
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

  it('maps a commit-time clash of two folders’ codes to the 409 product-tree-code-taken', () => {
    const atCommit = Object.assign(
      new Error(
        'duplicate key value violates unique constraint "product_folder_parent_id_code_key"',
      ),
      { detail: 'Key (parent_id, code)=(f-1, 04) already exists.' },
    );

    expect(problemFor(atCommit)).toMatchObject({
      typeUri: 'product-tree-code-taken',
      extensionMembers: { code: '04' },
    });
  });

  it('leaves an unrelated error to the other mappers', () => {
    expect(mappers.some((mapper) => mapper.canMap(new Error('other')))).toBe(
      false,
    );
  });
});
