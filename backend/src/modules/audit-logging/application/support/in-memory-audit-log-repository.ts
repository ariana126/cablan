import {
  AuditLogChangeRecord,
  AuditLogChangesRecord,
  AuditLogFilterOptionsRecord,
  AuditLogRepository,
  AuditLogSearchCriteria,
  AuditLogSearchResult,
  AuditRecordType,
  AuditSubject,
  RecordAuditLogEntryInput,
} from '@audit-logging/application/service/audit-log.repository';
import { Identity } from '@framework/domain';

// A hand-written fake, not a mock: from a query handler's or the projector's
// point of view, `AuditLogRepository` is an in-process collaborator, so
// tests use a real (if simplified) implementation that records what it was
// asked and returns a scripted response, rather than asserting call-by-call
// on a generic spy. It does not replicate `PrismaAuditLogRepository`'s own
// filtering/pagination/sorting SQL — that translation is
// infrastructure-specific — but `search()` does honour the AND-combined
// actors/recordTypes/actions/recordId/occurredAt-range filters in plain JS, since
// `ListAuditLogHandler`'s own spec relies on that to prove it passes the
// (already day-boundary-adjusted) filters through correctly.
function distinct<T extends string>(values: T[]): T[] {
  return [...new Set(values)].toSorted((a, b) => a.localeCompare(b));
}

export class InMemoryAuditLogRepository extends AuditLogRepository {
  public readonly recorded: RecordAuditLogEntryInput[] = [];
  public lastSearchCriteria: AuditLogSearchCriteria | undefined;
  public lastChangesLookupId: Identity | undefined;
  private filterOptionsResult: AuditLogFilterOptionsRecord | undefined;
  private changesByEntryId = new Map<string, AuditLogChangesRecord>();

  record(entry: RecordAuditLogEntryInput): Promise<void> {
    this.recorded.push(entry);
    return Promise.resolve();
  }

  search(criteria: AuditLogSearchCriteria): Promise<AuditLogSearchResult> {
    this.lastSearchCriteria = criteria;
    const {
      actors,
      recordTypes,
      actions,
      recordId,
      from,
      to,
      occurredAtWindows,
    } = criteria.filters;
    const excluded = criteria.filters.excludedRecordTypes ?? [];
    const matching = this.recorded
      .filter((entry) => !excluded.includes(entry.recordType))
      .filter(
        (entry) => actors === undefined || actors.includes(entry.actorName),
      )
      .filter(
        (entry) =>
          recordTypes === undefined || recordTypes.includes(entry.recordType),
      )
      .filter(
        (entry) => actions === undefined || actions.includes(entry.action),
      )
      .filter((entry) => recordId === undefined || entry.recordId === recordId)
      .filter((entry) => from === undefined || entry.occurredAt >= from)
      .filter((entry) => to === undefined || entry.occurredAt < to)
      .filter(
        ({ occurredAt }) =>
          occurredAtWindows === undefined ||
          occurredAtWindows.some(
            ({ start, end }) => start <= occurredAt && occurredAt < end,
          ),
      )
      // Reversed first, so a stable sort leaves same-instant entries
      // newest-recorded first, as the real repository's tie-breaker does.
      .toReversed()
      .toSorted((a, b) => b.occurredAt.getTime() - a.occurredAt.getTime());

    const start = (criteria.page - 1) * criteria.pageSize;
    const page = matching.slice(start, start + criteria.pageSize);

    return Promise.resolve({
      items: page.map((entry, index) => ({
        id: `entry-${start + index}`,
        occurredAt: entry.occurredAt,
        actorName: entry.actorName,
        recordType: entry.recordType,
        recordId: entry.recordId,
        action: entry.action,
      })),
      total: matching.length,
    });
  }

  respondToFilterOptionsWith(result: AuditLogFilterOptionsRecord): void {
    this.filterOptionsResult = result;
  }

  // Scripted when `respondToFilterOptionsWith` was called; otherwise the
  // distinct recorded values, sorted — enough for the handler's own spec.
  filterOptions(
    excludedRecordTypes: AuditRecordType[] = [],
  ): Promise<AuditLogFilterOptionsRecord> {
    if (this.filterOptionsResult !== undefined) {
      return Promise.resolve(this.filterOptionsResult);
    }
    const visible = this.recorded.filter(
      (entry) => !excludedRecordTypes.includes(entry.recordType),
    );
    return Promise.resolve({
      actors: distinct(visible.map((entry) => entry.actorName)),
      recordTypes: distinct(visible.map((entry) => entry.recordType)),
      actions: distinct(visible.map((entry) => entry.action)),
    });
  }

  seedChanges(
    id: string,
    changes: AuditLogChangeRecord[],
    subject: AuditSubject | null = null,
    recordType: AuditRecordType = AuditRecordType.Bom,
  ): void {
    this.changesByEntryId.set(id, { recordType, changes, subject });
  }

  findChangesByEntryId(id: Identity): Promise<AuditLogChangesRecord | null> {
    this.lastChangesLookupId = id;
    return Promise.resolve(this.changesByEntryId.get(id.asString()) ?? null);
  }
}
