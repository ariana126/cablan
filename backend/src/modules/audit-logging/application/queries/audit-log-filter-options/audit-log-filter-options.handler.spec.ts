import {
  AuditAction,
  AuditRecordType,
} from '@audit-logging/application/service/audit-log.repository';
import { InMemoryAuditLogRepository } from '@audit-logging/application/support/in-memory-audit-log-repository';
import { Role } from '@framework/domain';

import { AuditLogFilterOptionsHandler } from './audit-log-filter-options.handler';
import { AuditLogFilterOptionsQuery } from './audit-log-filter-options.query';

describe('AuditLogFilterOptionsHandler', () => {
  it('returns every distinct filterable value as a read model', async () => {
    const auditLogRepository = new InMemoryAuditLogRepository();
    auditLogRepository.respondToFilterOptionsWith({
      actors: ['Mostafa', 'Yashar'],
      recordTypes: [AuditRecordType.Bom, AuditRecordType.User],
      actions: [AuditAction.Registered, AuditAction.Edited],
    });
    const sut = new AuditLogFilterOptionsHandler(auditLogRepository);

    const result = await sut.execute();

    expect(result).toEqual({
      actors: ['Mostafa', 'Yashar'],
      recordTypes: [AuditRecordType.Bom, AuditRecordType.User],
      actions: [AuditAction.Registered, AuditAction.Edited],
    });
  });

  it('derives the options from the recorded entries, each value once', async () => {
    const auditLogRepository = new InMemoryAuditLogRepository();
    for (const actorName of ['Yashar', 'Mostafa', 'Yashar']) {
      await auditLogRepository.record({
        occurredAt: new Date('2026-06-24T09:00:00.000Z'),
        actorId: actorName,
        actorName,
        recordType: AuditRecordType.Bom,
        recordId: 'bom-1',
        action: AuditAction.Edited,
        changes: [],
      });
    }
    const sut = new AuditLogFilterOptionsHandler(auditLogRepository);

    const result = await sut.execute();

    expect(result).toEqual({
      actors: ['Mostafa', 'Yashar'],
      recordTypes: [AuditRecordType.Bom],
      actions: [AuditAction.Edited],
    });
  });

  it('returns empty option lists when nothing was ever recorded', async () => {
    const sut = new AuditLogFilterOptionsHandler(
      new InMemoryAuditLogRepository(),
    );

    const result = await sut.execute();

    expect(result).toEqual({ actors: [], recordTypes: [], actions: [] });
  });

  it('leaves out what only pro-forma entries carry for every reader but the System Admin', async () => {
    const auditLogRepository = new InMemoryAuditLogRepository();
    await auditLogRepository.record({
      occurredAt: new Date('2026-06-24T09:00:00.000Z'),
      actorId: 'yashar',
      actorName: 'Yashar',
      recordType: AuditRecordType.Bom,
      recordId: 'bom-1',
      action: AuditAction.Edited,
      changes: [],
      subject: null,
    });
    await auditLogRepository.record({
      occurredAt: new Date('2026-06-24T09:00:00.000Z'),
      actorId: 'karimi',
      actorName: 'کریمی',
      recordType: AuditRecordType.Proforma,
      recordId: 'ref-1',
      action: AuditAction.Voided,
      changes: [],
      subject: null,
    });
    const sut = new AuditLogFilterOptionsHandler(auditLogRepository);

    const forFactoryManager = await sut.execute(
      new AuditLogFilterOptionsQuery(Role.FactoryManager),
    );
    const forSystemAdmin = await sut.execute(
      new AuditLogFilterOptionsQuery(Role.SystemAdmin),
    );

    expect(forFactoryManager).toEqual({
      actors: ['Yashar'],
      recordTypes: [AuditRecordType.Bom],
      actions: [AuditAction.Edited],
    });
    expect(forSystemAdmin).toEqual({
      actors: ['Yashar', 'کریمی'],
      recordTypes: [AuditRecordType.Bom, AuditRecordType.Proforma],
      actions: [AuditAction.Edited, AuditAction.Voided],
    });
  });
});
