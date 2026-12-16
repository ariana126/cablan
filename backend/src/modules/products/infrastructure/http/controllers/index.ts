import { ComponentController } from '@products/infrastructure/http/controllers/component/component.controller';
import { MaterialController } from '@products/infrastructure/http/controllers/material/material.controller';
import { MaterialImportController } from '@products/infrastructure/http/controllers/material-import/material-import.controller';
import { ProductController } from '@products/infrastructure/http/controllers/product/product.controller';
import { ProductAttributeController } from '@products/infrastructure/http/controllers/product-attribute/product-attribute.controller';
import { ProductFamilyController } from '@products/infrastructure/http/controllers/product-family/product-family.controller';
import { ProductFolderController } from '@products/infrastructure/http/controllers/product-folder/product-folder.controller';
import { TemporaryProductController } from '@products/infrastructure/http/controllers/temporary-product/temporary-product.controller';
import { TemporaryProductRegistrationController } from '@products/infrastructure/http/controllers/temporary-product-registration/temporary-product-registration.controller';

// The order is load-bearing. Swagger emits routes, and the DTO schemas they
// reference, in controller registration order. Materials, components, products
// is the order they had as three modules, so keeping it keeps their part of
// docs/openapi.json byte-identical; the material import (issue #74) came later
// and goes after them for the same reason, and the product tree's folders
// after that, what products are classified by (issue #149) after those, and
// temporary products (issue #152) last of all.
export const Controllers = [
  MaterialController,
  ComponentController,
  ProductController,
  MaterialImportController,
  ProductFolderController,
  ProductAttributeController,
  ProductFamilyController,
  TemporaryProductRegistrationController,
  TemporaryProductController,
];
