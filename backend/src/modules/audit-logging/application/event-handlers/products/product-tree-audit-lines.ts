import { AuditChange } from '@audit-logging/application/service/audit-log.repository';
import type { ProductRenamed } from '@products/domain/events/product-renamed.event';

/** A product's naming (issue #141) as the audit log reads it. */
export const PRODUCT_NAMING_LABELS: Readonly<
  Record<ProductRenamed['naming'], string>
> = {
  path: 'بر اساس مسیر',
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
