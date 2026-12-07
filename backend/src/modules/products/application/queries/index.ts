import { GetCompositionCatalogHandler } from '@products/application/queries/get-composition-catalog/get-composition-catalog.handler';
import { GetProductHandler } from '@products/application/queries/get-product/get-product.handler';
import { GetProductFolderDeletionHandler } from '@products/application/queries/get-product-folder-deletion/get-product-folder-deletion.handler';
import { ListComponentsHandler } from '@products/application/queries/list-components/list-components.handler';
import { ListMaterialsHandler } from '@products/application/queries/list-materials/list-materials.handler';
import { ListProductFoldersHandler } from '@products/application/queries/list-product-folders/list-product-folders.handler';
import { ListProductsHandler } from '@products/application/queries/list-products/list-products.handler';
import { PreviewMaterialImportHandler } from '@products/application/queries/preview-material-import/preview-material-import.handler';

export const QueryHandlers = [
  // materials
  ListMaterialsHandler,
  PreviewMaterialImportHandler,
  // components
  ListComponentsHandler,
  // the catalog an MI's composition is built from
  GetCompositionCatalogHandler,
  // products
  ListProductsHandler,
  GetProductHandler,
  // product folders
  ListProductFoldersHandler,
  GetProductFolderDeletionHandler,
];
