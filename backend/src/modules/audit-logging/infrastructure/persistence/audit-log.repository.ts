import {
  AuditAction,
  AuditLogChangesRecord,
  AuditLogFilterOptionsRecord,
  AuditLogFilters,
  AuditLogRepository,
  AuditLogSearchCriteria,
  AuditLogSearchResult,
  AuditRecordType,
  RecordAuditLogEntryInput,
} from '@audit-logging/application/service/audit-log.repository';
import { Identity } from '@framework/domain';
import { PrismaService } from '@framework/infrastructure';
import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import { Prisma } from '@prisma/client';

// This module's only Prisma-facing adapter: there is no aggregate/write
// model, so unlike every other module's `Prisma*Repository` this never maps
// to/from a domain entity — `record()`/`search()`/`findChangesByEntryId()`
// all deal in the same plain records `AuditLogRepository` itself declares.
@Injectable()
export class PrismaAuditLogRepository implements AuditLogRepository {
  constructor(
    private readonly prisma: PrismaService,
    private readonly txHost: TransactionHost<
      TransactionalAdapterPrisma<PrismaService>
    >,
  ) {}

  // On `txHost.tx`, not `prisma`: `record()` runs inside the aggregate
  // write's transaction (ADR 0007), so the entry commits or rolls back with
  // the change it describes. The three reads below never run inside a write
  // and stay on `prisma`.
  async record(entry: RecordAuditLogEntryInput): Promise<void> {
    await this.txHost.tx.auditLogEntry.create({
      data: {
        occurredAt: entry.occurredAt,
        actorId: entry.actorId,
        actorName: entry.actorName,
        recordType: entry.recordType,
        recordId: entry.recordId,
        action: entry.action,
        subjectField: entry.subject?.field ?? null,
        subjectValue: entry.subject?.value ?? null,
        changes:
          entry.changes.length === 0
            ? undefined
            : {
                create: entry.changes.map((change, position) => ({
                  position,
                  field: change.field,
                  previousValue: change.previousValue,
                  newValue: change.newValue,
                })),
              },
      },
    });
  }

  async search(
    criteria: AuditLogSearchCriteria,
  ): Promise<AuditLogSearchResult> {
    const where = toWhereInput(criteria.filters);
    const skip = (criteria.page - 1) * criteria.pageSize;

    const [records, total] = await Promise.all([
      this.prisma.auditLogEntry.findMany({
        where,
        // `sequence` breaks ties between entries written at the same
        // instant — an edit and the return to pending it caused share one
        // transaction and, under the pinned test clock, one `occurredAt`.
        orderBy: [{ occurredAt: 'desc' }, { sequence: 'desc' }],
        skip,
        take: criteria.pageSize,
        select: {
          id: true,
          occurredAt: true,
          actorName: true,
          recordType: true,
          recordId: true,
          action: true,
        },
      }),
      this.prisma.auditLogEntry.count({ where }),
    ]);

    return {
      items: records.map((record) => ({
        id: record.id,
        occurredAt: record.occurredAt,
        actorName: record.actorName,
        recordType: record.recordType as AuditRecordType,
        recordId: record.recordId,
        action: record.action as AuditAction,
      })),
      total,
    };
  }

  async filterOptions(
    excludedRecordTypes: AuditRecordType[] = [],
  ): Promise<AuditLogFilterOptionsRecord> {
    const where: Prisma.AuditLogEntryWhereInput =
      excludedRecordTypes.length === 0
        ? {}
        : { recordType: { notIn: excludedRecordTypes } };
    const [actors, recordTypes, actions] = await Promise.all([
      this.prisma.auditLogEntry.findMany({
        where,
        distinct: ['actorName'],
        select: { actorName: true },
        orderBy: { actorName: 'asc' },
      }),
      this.prisma.auditLogEntry.findMany({
        where,
        distinct: ['recordType'],
        select: { recordType: true },
        orderBy: { recordType: 'asc' },
      }),
      this.prisma.auditLogEntry.findMany({
        where,
        distinct: ['action'],
        select: { action: true },
        orderBy: { action: 'asc' },
      }),
    ]);

    return {
      actors: actors.map((record) => record.actorName),
      recordTypes: recordTypes.map(
        (record) => record.recordType as AuditRecordType,
      ),
      actions: actions.map((record) => record.action as AuditAction),
    };
  }

  async findChangesByEntryId(
    id: Identity,
  ): Promise<AuditLogChangesRecord | null> {
    const record = await this.prisma.auditLogEntry.findUnique({
      where: { id: id.asString() },
      include: { changes: { orderBy: { position: 'asc' } } },
    });
    if (!record) {
      return null;
    }

    return {
      recordType: record.recordType as AuditRecordType,
      changes: record.changes.map((change) => ({
        field: change.field,
        previousValue: change.previousValue,
        newValue: change.newValue,
      })),
      subject:
        record.subjectField === null || record.subjectValue === null
          ? null
          : { field: record.subjectField, value: record.subjectValue },
    };
  }
}

// A filter field left `undefined` on `AuditLogFilters` means unfiltered — the
// same convention `BomReportFilters`/`toWhereInput` use in `boms` (see
// `PrismaBomReportRepository`). `to` here is already the exclusive
// start-of-next-day instant `ListAuditLogHandler` computed; this function
// only ever compares plain instants.
function toWhereInput(
  filters: AuditLogFilters,
): Prisma.AuditLogEntryWhereInput {
  const where: Prisma.AuditLogEntryWhereInput = {};

  // `in: []` is Prisma's "match nothing" — exactly what an empty-array
  // filter must mean, so `undefined` (unfiltered) vs `[]` needs no branching.
  if (filters.actors !== undefined) {
    where.actorName = { in: filters.actors };
  }
  const excluded = filters.excludedRecordTypes ?? [];
  if (filters.recordTypes !== undefined || excluded.length > 0) {
    where.recordType = {
      ...(filters.recordTypes === undefined ? {} : { in: filters.recordTypes }),
      ...(excluded.length === 0 ? {} : { notIn: excluded }),
    };
  }
  if (filters.actions !== undefined) {
    where.action = { in: filters.actions };
  }
  if (filters.recordId !== undefined) {
    where.recordId = filters.recordId;
  }
  if (filters.from !== undefined || filters.to !== undefined) {
    where.occurredAt = {
      ...(filters.from === undefined ? {} : { gte: filters.from }),
      ...(filters.to === undefined ? {} : { lt: filters.to }),
    };
  }

  // Beside `where.occurredAt`, not in it, so both must hold. `OR: []` is
  // Prisma's "match nothing", like `in: []` above.
  if (filters.occurredAtWindows !== undefined) {
    where.OR = filters.occurredAtWindows.map(({ start, end }) => ({
      occurredAt: { gte: start, lt: end },
    }));
  }

  return where;
}
