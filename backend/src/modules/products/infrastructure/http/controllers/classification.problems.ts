import { domainErrorSchema } from '@framework/infrastructure';

// The problem types of product families, attributes and their values (issue
// #149), as the OpenAPI spec documents them.

export const ProductFamilyNotFoundSchema = domainErrorSchema(
  'product-family-not-found',
  'Product Family Not Found',
  404,
  'No product family has the id 550e8400-e29b-41d4-a716-446655440000',
  {
    familyId: {
      type: 'string',
      example: '550e8400-e29b-41d4-a716-446655440000',
    },
  },
);

export const ProductAttributeNotFoundSchema = domainErrorSchema(
  'product-attribute-not-found',
  'Product Attribute Not Found',
  404,
  'No product attribute has the id 550e8400-e29b-41d4-a716-446655440000',
  {
    attributeId: {
      type: 'string',
      example: '550e8400-e29b-41d4-a716-446655440000',
    },
  },
);

export const ProductFamilyNameTakenSchema = domainErrorSchema(
  'product-family-name-taken',
  'Product Family Name Taken',
  409,
  'A product family is already named "کابل شبکه"',
  { name: { type: 'string', example: 'کابل شبکه' } },
);

export const ProductAttributeNameTakenSchema = domainErrorSchema(
  'product-attribute-name-taken',
  'Product Attribute Name Taken',
  409,
  'A product attribute is already named "جنس هادی"',
  { name: { type: 'string', example: 'جنس هادی' } },
);

export const ProductAttributeValueNameTakenSchema = domainErrorSchema(
  'product-attribute-value-name-taken',
  'Product Attribute Value Name Taken',
  409,
  'The attribute already has a value named "مس"',
  { name: { type: 'string', example: 'مس' } },
);

export const ProductAttributeValueMissingSchema = domainErrorSchema(
  'product-attribute-value-missing',
  'Product Attribute Value Missing',
  400,
  'No value is given for the attribute "مارک"',
  { attributeName: { type: 'string', example: 'مارک' } },
);

export const ProductAttributeValueNotAllowedSchema = domainErrorSchema(
  'product-attribute-value-not-allowed',
  'Product Attribute Value Not Allowed',
  400,
  '"0.60" is not allowed for "مقطع هادی" in this branch',
  {
    attributeName: { type: 'string', example: 'مقطع هادی' },
    valueName: { type: 'string', example: '0.60' },
  },
);

export const ProductFullNamesClashSchema = domainErrorSchema(
  'product-full-names-clash',
  'Product Full Names Clash',
  409,
  'The change would give one full name to: کابل شبکه مس, کابل شبکه CCA',
  {
    products: {
      type: 'array',
      items: { type: 'string' },
      example: ['کابل شبکه مس', 'کابل شبکه CCA'],
    },
  },
);

export const ProductFamilyAttributeValuesMissingSchema = domainErrorSchema(
  'product-family-attribute-values-missing',
  'Product Family Attribute Values Missing',
  409,
  'No "مارک" is given for 1 products',
  {
    attributeName: { type: 'string', example: 'مارک' },
    products: {
      type: 'array',
      items: { type: 'string' },
      example: ['کابل شبکه مس'],
    },
  },
);

/** `branches`: at most ten, each the names of its values. */
export const ProductFamilyStructureIncompleteSchema = domainErrorSchema(
  'product-family-structure-incomplete',
  'Product Family Structure Incomplete',
  409,
  'No values are allowed yet after: مس › 0.52',
  {
    branches: {
      type: 'array',
      items: { type: 'string' },
      example: ['مس › 0.52'],
    },
  },
);

export const ProductFamilyStructureTooLargeSchema = domainErrorSchema(
  'product-family-structure-too-large',
  'Product Family Structure Too Large',
  409,
  'The family allows more than 200000 combinations to reorder',
);

const PATH = {
  type: 'array',
  items: { type: 'string' },
  example: ['کابل شبکه', 'مس', '0.52'],
};

/** Every product the change would alter, as it is and as it would be. */
export const ProductClassificationChangeUnconfirmedSchema = domainErrorSchema(
  'product-classification-change-unconfirmed',
  'Product Classification Change Unconfirmed',
  409,
  'The change alters 1 products: confirm it',
  {
    products: {
      type: 'array',
      items: {
        type: 'object',
        required: [
          'id',
          'fullName',
          'newFullName',
          'fullCode',
          'newFullCode',
          'path',
          'newPath',
          'inUse',
        ],
        properties: {
          id: {
            type: 'string',
            example: '550e8400-e29b-41d4-a716-446655440000',
          },
          fullName: { type: 'string', example: 'کابل شبکه مس 0.52' },
          newFullName: { type: 'string', example: 'کابل شبکه مسی 0.52' },
          fullCode: { type: 'string', example: '01/01/02/01' },
          newFullCode: { type: 'string', example: '01/01/02/01' },
          path: PATH,
          newPath: { ...PATH, example: ['کابل شبکه', 'مسی', '0.52'] },
          inUse: {
            type: 'boolean',
            example: false,
            description: 'Whether a record references it',
          },
        },
      },
    },
  },
);
