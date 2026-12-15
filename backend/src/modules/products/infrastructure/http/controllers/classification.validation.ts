// What the DTOs of products, families, attributes and their values share.

/**
 * For `ValidateIf`, on a field that may be left out but not sent as `null` —
 * which `IsOptional` would let through to the value object's 500.
 */
export const whenSent = (_: object, value: unknown): boolean =>
  value !== undefined;

/** A name is trimmed before validation, so one of spaces alone is a 400 on it. */
export const asTypedName = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

/** How the OpenAPI spec describes `confirmed`. */
export const CONFIRMED_DESCRIPTION =
  'Apply it though it alters products. Without it such a change is refused with the 409 product-classification-change-unconfirmed, listing them';
