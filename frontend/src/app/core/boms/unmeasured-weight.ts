/**
 * A daily-BOM line never weighed (issue #136): the System Admin's correction of a product in use
 * adds its new materials to every daily BOM of the product **unmeasured** — `weight: null` — rather
 * than inventing a measurement. Wherever a weight is shown it reads this, and the line has no
 * difference from its standard (no pill).
 */
export const UNMEASURED_WEIGHT = 'ثبت نشده';

/** The API's weight as this app keeps it: absent reads 0 as before; `null` stays unmeasured. */
export const measuredOrNull = (weight: number | null | undefined): number | null =>
  weight === undefined ? 0 : weight;
