import { domainErrorSchema } from '@framework/infrastructure';

// The product tree's problem types, as the OpenAPI spec documents them —
// shared by the folder and product routes.

export const ProductFolderNotFoundSchema = domainErrorSchema(
  'product-folder-not-found',
  'Product Folder Not Found',
  404,
  'No product folder has the id 550e8400-e29b-41d4-a716-446655440000',
  {
    folderId: {
      type: 'string',
      example: '550e8400-e29b-41d4-a716-446655440000',
    },
  },
);

export const ProductTreeCodeTakenSchema = domainErrorSchema(
  'product-tree-code-taken',
  'Product Tree Code Taken',
  409,
  'Another folder or product here already has the code "04"',
  { code: { type: 'string', example: '04' } },
);

// Issue #148: the system codes a node 01 to 99 under its parent.
export const ProductTreeParentFullSchema = domainErrorSchema(
  'product-tree-parent-full',
  'Product Tree Parent Full',
  409,
  'Every code from 01 to 99 is taken in folder 550e8400-e29b-41d4-a716-446655440000',
  {
    folderId: {
      type: 'string',
      nullable: true,
      example: '550e8400-e29b-41d4-a716-446655440000',
    },
  },
);

// Issue #152: nobody registers a temporary product while that is off.
export const TemporaryProductRegistrationDisabledSchema = domainErrorSchema(
  'temporary-product-registration-disabled',
  'Temporary Product Registration Disabled',
  409,
  'The registration of temporary products is switched off',
);

export const ProductFullNameTakenSchema = domainErrorSchema(
  'product-full-name-taken',
  'Product Full Name Taken',
  409,
  'Another product\'s full name is already "شبکه UTP مس"',
  { fullName: { type: 'string', example: 'شبکه UTP مس' } },
);

// Only a product without a family is classified.
export const ProductAlreadyClassifiedSchema = domainErrorSchema(
  'product-already-classified',
  'Product Already Classified',
  409,
  'Product 550e8400-e29b-41d4-a716-446655440000 already has a family',
  {
    productId: {
      type: 'string',
      example: '550e8400-e29b-41d4-a716-446655440000',
    },
  },
);
