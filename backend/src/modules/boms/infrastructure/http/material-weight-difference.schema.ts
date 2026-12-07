// The OpenAPI shape of `MaterialWeightDifference`, shared by the dashboard's
// per-product rows and the post-registration preview so both document — and
// return — one line shape.
export const MaterialWeightDifferenceSchema = {
  properties: {
    componentId: {
      type: 'string',
      example: '550e8400-e29b-41d4-a716-446655440001',
    },
    componentName: { type: 'string', example: 'مغزی' },
    materialId: {
      type: 'string',
      example: '550e8400-e29b-41d4-a716-446655440002',
    },
    materialName: { type: 'string', example: 'مس' },
    actualWeight: {
      type: 'number',
      nullable: true,
      example: 12,
      description:
        'The weight recorded on the daily BOM; `null` for a line never weighed (issue #136)',
    },
    standardWeight: {
      type: 'number',
      nullable: true,
      example: 10,
      description:
        'The weight on the pinned standard BOM; 0 when the component/material pair is not on it; `null` when the daily BOM is pinned to no standard BOM (ADR 0011)',
    },
    difference: {
      type: 'number',
      nullable: true,
      example: 2,
      description:
        '|actualWeight - standardWeight|, the absolute deviation from the standard weight (above and below count alike), rounded to 6 decimal places; `null` for an unmeasured line, which also adds nothing to the score',
    },
  },
} as const;
