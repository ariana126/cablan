import { AuditChange } from '@audit-logging/application/service/audit-log.repository';
import type { AllowedValueSnapshot } from '@products/domain/events/product-family-allowed-values-changed.event';
import type { ProductRenamed } from '@products/domain/events/product-renamed.event';

/** A product's naming (issue #141) as the audit log reads it. */
export const PRODUCT_NAMING_LABELS: Readonly<
  Record<ProductRenamed['naming'], string>
> = {
  automatic: 'خودکار',
  manual: 'دستی',
};

/** One line per field whose value changed, in the order given. */
export function changedLines(
  fields: readonly (readonly [field: string, previous: string, next: string])[],
): AuditChange[] {
  return fields
    .filter(([, previous, next]) => previous !== next)
    .map(([field, previousValue, newValue]) => ({
      field,
      previousValue,
      newValue,
    }));
}

/** Names as one value: «جنس هادی، مارک». */
export const listed = (names: readonly string[]): string => names.join('، ');

/**
 * The line of one list of a family's allowed values: field
 * `allowedValues:<attribute>` for all branches, and
 * `allowedValues:<attribute>:<branch>` («مس › 0.52») for one. `null`, a branch
 * without a list of its own, reads as nothing; a list of no values as
 * «هیچ‌کدام», which is another thing.
 */
export function allowedValuesLine(
  attributeName: string,
  branch: readonly string[] | null,
  previous: readonly AllowedValueSnapshot[] | null,
  next: readonly AllowedValueSnapshot[] | null,
): readonly [field: string, previous: string, next: string] {
  const field = ['allowedValues', attributeName];
  return [
    (branch === null ? field : [...field, branch.join(' › ')]).join(':'),
    allowedValuesText(previous),
    allowedValuesText(next),
  ];
}

function allowedValuesText(
  values: readonly AllowedValueSnapshot[] | null,
): string {
  if (values === null) {
    return '';
  }
  return values.length === 0
    ? 'هیچ‌کدام'
    : listed(
        values.map(({ name, showInName }) =>
          showInName ? name : `${name} (بدون نمایش در نام)`,
        ),
      );
}
