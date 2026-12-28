import { Role } from '@framework/domain';

import { AuditRecordType } from './audit-log.repository';

/**
 * Record types only the System Admin may see in the audit log: finance's
 * (design S8 of finance area 1 — only the CEO, the sales roles and the
 * treasurer reach finance, and of them only the CEO reads the audit log).
 * Every other reader — the Factory Manager today, or a reader not known —
 * never sees their entries, in the list, the filter options or an entry's
 * details.
 */
const SYSTEM_ADMIN_ONLY: readonly AuditRecordType[] = [
  AuditRecordType.Proforma,
  AuditRecordType.CustomerAccount,
  AuditRecordType.SalesInvoice,
];

export function recordTypesHiddenFrom(role: Role | null): AuditRecordType[] {
  return role === Role.SystemAdmin ? [] : [...SYSTEM_ADMIN_ONLY];
}
