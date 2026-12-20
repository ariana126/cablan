import { Identity, Role } from '@framework/domain';

// An entry of a record type hidden from `viewerRole` is answered as not found
// (`recordTypesHiddenFrom`; `null` = a reader not known).
export class GetAuditLogChangesQuery {
  constructor(
    public readonly auditLogEntryId: Identity,
    public readonly viewerRole: Role | null = null,
  ) {}
}
