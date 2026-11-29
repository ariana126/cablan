import { RecordDependenciesModule } from '@framework/infrastructure';
import { Module } from '@nestjs/common';
import { CommandHandlers } from '@products/application/commands';
import { QueryHandlers } from '@products/application/queries';
import { MaterialImportSheetReader } from '@products/application/service/material-import-sheet-reader';
import { ProductCompositionFactory } from '@products/application/service/product-composition.factory';
import { ProductFolderDependentsProbe } from '@products/application/service/product-folder-dependents.probe';
import { ProductTree } from '@products/application/service/product-tree';
import { ProductTreeLock } from '@products/application/service/product-tree-lock';
import { ComponentRepository } from '@products/domain/service/component.repository';
import { MaterialRepository } from '@products/domain/service/material.repository';
import { MaterialImportRepository } from '@products/domain/service/material-import.repository';
import { MaterialImportReversion } from '@products/domain/service/material-import-reversion';
import { ProductRepository } from '@products/domain/service/product.repository';
import { ProductFolderRepository } from '@products/domain/service/product-folder.repository';
import { Controllers } from '@products/infrastructure/http/controllers';

import { PrismaComponentRepository } from './persistence/component.repository';
import { PrismaMaterialRepository } from './persistence/material.repository';
import { PrismaMaterialImportRepository } from './persistence/material-import.repository';
import { PrismaProductRepository } from './persistence/product.repository';
import { PrismaProductFolderRepository } from './persistence/product-folder.repository';
import { PrismaProductTreeLock } from './persistence/product-tree.lock';
import { PrismaProductsCorrectionPropagator } from './persistence/products-correction.propagator';
import { PrismaProductsDependentsProbe } from './persistence/products-dependents.probe';
import { XlsxMaterialImportSheetReader } from './spreadsheet/xlsx-material-import-sheet-reader';

@Module({
  // `RecordDependencies` for the edit/delete guards (issue #94).
  imports: [RecordDependenciesModule],
  controllers: [...Controllers],
  providers: [
    // Which of this module's records reference another (issue #94) —
    // found by `RecordDependenciesModule`, never named by framework.
    PrismaProductsDependentsProbe,
    // The product tree: a folder is in use while a product below it is.
    ProductFolderDependentsProbe,
    // Where this module's snapshots of a corrected name are rewritten
    // (issue #110) — found by `RecordDependenciesModule` the same way.
    PrismaProductsCorrectionPropagator,
    ...CommandHandlers,
    ...QueryHandlers,
    ProductCompositionFactory,
    ProductTree,
    { provide: MaterialRepository, useClass: PrismaMaterialRepository },
    { provide: ComponentRepository, useClass: PrismaComponentRepository },
    { provide: ProductRepository, useClass: PrismaProductRepository },
    {
      provide: ProductFolderRepository,
      useClass: PrismaProductFolderRepository,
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
    {
      provide: MaterialImportReversion,
      useFactory: (
        materialImports: MaterialImportRepository,
        materials: MaterialRepository,
        products: ProductRepository,
      ) => new MaterialImportReversion(materialImports, materials, products),
      inject: [MaterialImportRepository, MaterialRepository, ProductRepository],
    },
  ],
})
export class ProductsModule {}
