// The folder routes' response bodies, as the OpenAPI spec documents them —
// inline schemas, like the other controllers', since a response is never
// validated.

/** A folder of the product tree, as `GET /product-folders` lists it. */
export const ProductFolderSchema = {
  properties: {
    id: { type: 'string', example: '550e8400-e29b-41d4-a716-446655440000' },
    parentId: { type: 'string', nullable: true, example: null },
    name: { type: 'string', example: 'UTP' },
    code: { type: 'string', example: '003' },
    fullName: { type: 'string', example: 'شبکه UTP' },
    fullCode: { type: 'string', example: '02/003' },
  },
} as const;

/** What deleting a folder would delete: itself and every folder below it. */
export const ProductFolderDeletionSchema = {
  properties: { folderCount: { type: 'number', example: 3 } },
} as const;

export const ProductFolderCreatedSchema = {
  properties: {
    id: { type: 'string', example: '550e8400-e29b-41d4-a716-446655440000' },
  },
} as const;
