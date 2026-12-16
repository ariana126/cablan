import { RecordDependencies } from '@framework/application';
import { RecordDependenciesModule } from '@framework/infrastructure';
import { Module } from '@nestjs/common';
import { CommandHandlers } from '@products/application/commands';
import { QueryHandlers } from '@products/application/queries';
import { DependentsMaterialUsage } from '@products/application/service/dependents-material-usage';
import { MaterialImportSheetReader } from '@products/application/service/material-import-sheet-reader';
import { ProductClassificationDependentsProbe } from '@products/application/service/product-classification-dependents.probe';
import { ProductClassifications } from '@products/application/service/product-classifications';
import { ProductFolderDependentsProbe } from '@products/application/service/product-folder-dependents.probe';
import { ProductReadModels } from '@products/application/service/product-read-models';
import { ProductStructureChanges } from '@products/application/service/product-structure-changes';
import { ProductTree } from '@products/application/service/product-tree';
import { ProductTreeLock } from '@products/application/service/product-tree-lock';
import { ComponentRepository } from '@products/domain/service/component.repository';
import { MaterialRepository } from '@products/domain/service/material.repository';
import { MaterialImportRepository } from '@products/domain/service/material-import.repository';
import { MaterialImportReversion } from '@products/domain/service/material-import-reversion';
import { ProductRepository } from '@products/domain/service/product.repository';
import { ProductAttributeRepository } from '@products/domain/service/product-attribute.repository';
import { ProductFamilyRepository } from '@products/domain/service/product-family.repository';
import { ProductFolderRepository } from '@products/domain/service/product-folder.repository';
import { TemporaryProductRegistrationRepository } from '@products/domain/service/temporary-product-registration.repository';
import { Controllers } from '@products/infrastructure/http/controllers';

import { PrismaComponentRepository } from './persistence/component.repository';
import { PrismaMaterialRepository } from './persistence/material.repository';
import { PrismaMaterialImportRepository } from './persistence/material-import.repository';
import { PrismaProductRepository } from './persistence/product.repository';
import { PrismaProductAttributeRepository } from './persistence/product-attribute.repository';
import { PrismaProductFamilyRepository } from './persistence/product-family.repository';
import { PrismaProductFolderRepository } from './persistence/product-folder.repository';
import { PrismaProductTreeLock } from './persistence/product-tree.lock';
import { PrismaTemporaryProductRegistrationRepository } from './persistence/temporary-product-registration.repository';
import { XlsxMaterialImportSheetReader } from './spreadsheet/xlsx-material-import-sheet-reader';

@Module({
  // `RecordDependencies` for the edit/delete guards (issue #94).
  imports: [RecordDependenciesModule],
  controllers: [...Controllers],
  providers: [
    // The product tree: a folder is in use while a product below it is
    // (issue #94) — found by `RecordDependenciesModule`, never named by
    // framework. A product references no other record since ADR 0011: its
    // MIs reference it, the catalog's components and materials.
    ProductFolderDependentsProbe,
    // What products are classified by (issue #149): a family and a value are
    // in use through their products, an attribute through its families.
    ProductClassificationDependentsProbe,
    ...CommandHandlers,
    ...QueryHandlers,
    ProductTree,
    ProductClassifications,
    ProductStructureChanges,
    ProductReadModels,
    { provide: MaterialRepository, useClass: PrismaMaterialRepository },
    { provide: ComponentRepository, useClass: PrismaComponentRepository },
    { provide: ProductRepository, useClass: PrismaProductRepository },
    {
      provide: ProductAttributeRepository,
      useClass: PrismaProductAttributeRepository,
    },
    {
      provide: ProductFamilyRepository,
      useClass: PrismaProductFamilyRepository,
    },
    {
      provide: ProductFolderRepository,
      useClass: PrismaProductFolderRepository,
    },
    {
      provide: TemporaryProductRegistrationRepository,
      useClass: PrismaTemporaryProductRegistrationRepository,
    },
    { provide: ProductTreeLock, useClass: PrismaProductTreeLock },
    {
      provide: MaterialImportRepository,
      useClass: PrismaMaterialImportRepository,
    },
    {
      provide: MaterialImportSheetReader,
      useClass: XlsxMaterialImportSheetReader,
    },
    // A domain service carries no Nest decorator, so it is built here.
    // A material is in use while any record references it — an MI, a
    // standard BOM or a daily BOM, whichever module holds it (issue #94).
    {
      provide: MaterialImportReversion,
      useFactory: (
        materialImports: MaterialImportRepository,
        materials: MaterialRepository,
        recordDependencies: RecordDependencies,
      ) =>
        new MaterialImportReversion(
          materialImports,
          materials,
          new DependentsMaterialUsage(recordDependencies),
        ),
      inject: [
        MaterialImportRepository,
        MaterialRepository,
        RecordDependencies,
      ],
    },
  ],
})
export class ProductsModule {}
