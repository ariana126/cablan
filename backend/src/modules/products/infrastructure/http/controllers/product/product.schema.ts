import { PRODUCT_NAMINGS } from '@products/domain/value/product-naming.vo';

// `code`/`fullCode` are null only for a product stored before the product tree
// and not yet carried over (test stack); `familyId`/`familyName` for one
// carried over from before families (issue #149) or registered as a temporary
// one (issue #152). Shared by the two routes registering a product.
export const ProductSchema = {
  properties: {
    id: {
      type: 'string',
      example: '550e8400-e29b-41d4-a716-446655440000',
    },
    name: {
      type: 'string',
      description: 'Empty when named automatically, else the full name',
      example: '',
    },
    naming: {
      type: 'string',
      enum: [...PRODUCT_NAMINGS],
      example: 'automatic',
    },
    code: { type: 'string', nullable: true, example: '07' },
    folderId: {
      type: 'string',
      nullable: true,
      example: '550e8400-e29b-41d4-a716-446655440003',
    },
    fullName: { type: 'string', example: 'کابل شبکه مس 0.52' },
    fullCode: { type: 'string', nullable: true, example: '01/01/02/01' },
    familyId: {
      type: 'string',
      nullable: true,
      example: '550e8400-e29b-41d4-a716-446655440004',
    },
    familyName: { type: 'string', nullable: true, example: 'کابل شبکه' },
    attributes: {
      type: 'array',
      description: 'Its values, in the order the product tree branches by',
      items: {
        type: 'object',
        required: ['attributeId', 'attributeName', 'valueId', 'valueName'],
        properties: {
          attributeId: {
            type: 'string',
            example: '550e8400-e29b-41d4-a716-446655440001',
          },
          attributeName: { type: 'string', example: 'جنس هادی' },
          valueId: {
            type: 'string',
            example: '550e8400-e29b-41d4-a716-446655440002',
          },
          valueName: { type: 'string', example: 'مس' },
        },
      },
    },
  },
};
