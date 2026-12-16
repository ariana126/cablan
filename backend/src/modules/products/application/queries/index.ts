import { GetCompositionCatalogHandler } from '@products/application/queries/get-composition-catalog/get-composition-catalog.handler';
import { GetProductHandler } from '@products/application/queries/get-product/get-product.handler';
import { GetTemporaryProductRegistrationHandler } from '@products/application/queries/get-temporary-product-registration/get-temporary-product-registration.handler';
import { ListComponentsHandler } from '@products/application/queries/list-components/list-components.handler';
import { ListMaterialsHandler } from '@products/application/queries/list-materials/list-materials.handler';
import { ListProductAttributesHandler } from '@products/application/queries/list-product-attributes/list-product-attributes.handler';
import { ListProductFamiliesHandler } from '@products/application/queries/list-product-families/list-product-families.handler';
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
  // temporary products
  GetTemporaryProductRegistrationHandler,
  // product folders
  ListProductFoldersHandler,
  // what products are classified by
  ListProductAttributesHandler,
  ListProductFamiliesHandler,
];
