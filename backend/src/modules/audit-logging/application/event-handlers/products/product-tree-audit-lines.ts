import { AuditChange } from '@audit-logging/application/service/audit-log.repository';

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
