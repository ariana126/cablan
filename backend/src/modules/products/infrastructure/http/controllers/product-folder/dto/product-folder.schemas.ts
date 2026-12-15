// The folder route's response body, as the OpenAPI spec documents it — an
// inline schema, like the other controllers', since a response is never
// validated.

/** A folder of the product tree, as `GET /product-folders` lists it. */
export const ProductFolderSchema = {
  properties: {
    id: { type: 'string', example: '550e8400-e29b-41d4-a716-446655440000' },
    parentId: { type: 'string', nullable: true, example: null },
    name: { type: 'string', example: 'مس' },
    code: { type: 'string', example: '03' },
    fullName: { type: 'string', example: 'کابل شبکه مس' },
    fullCode: { type: 'string', example: '02/03' },
  },
} as const;
