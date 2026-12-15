/**
 * How a product's full name is made: from its family and values
 * (`automatic`), or typed whole (`manual`).
 */
export const PRODUCT_NAMINGS = ['automatic', 'manual'] as const;

export type ProductNaming = (typeof PRODUCT_NAMINGS)[number];
