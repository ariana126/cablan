import { Role } from '@framework/domain';

import { AuditRecordType } from './audit-log.repository';

/**
 * Record types only the System Admin may see in the audit log: finance's
 * (design S8 of finance area 1 — only the CEO and the sales roles reach
 * finance, and the sales roles do not read the audit log). Every other
 * reader — the Factory Manager today, or a reader not known — never sees
 * their entries, in the list, the filter options or an entry's details.
 */
const SYSTEM_ADMIN_ONLY: readonly AuditRecordType[] = [
  AuditRecordType.Proforma,
  AuditRecordType.CustomerAccount,
  AuditRecordType.SalesInvoice,
];

export function recordTypesHiddenFrom(role: Role | null): AuditRecordType[] {
  return role === Role.SystemAdmin ? [] : [...SYSTEM_ADMIN_ONLY];
}
