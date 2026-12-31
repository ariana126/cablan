import {
  AuditAction,
  AuditRecordType,
} from '@audit-logging/application/service/audit-log.repository';
import { InMemoryAuditLogRepository } from '@audit-logging/application/support/in-memory-audit-log-repository';
import { InMemoryShiftCalendarReader } from '@audit-logging/application/support/in-memory-shift-calendar-reader';
import { Role } from '@framework/domain';

import {
  endOfCalendarDayExclusive,
  ListAuditLogHandler,
} from './list-audit-log.handler';
import { ListAuditLogQuery } from './list-audit-log.query';

describe('endOfCalendarDayExclusive', () => {
  it('a midnight-UTC date becomes midnight-UTC the following day', () => {
    expect(
      endOfCalendarDayExclusive(new Date('2026-06-24T00:00:00.000Z')),
    ).toEqual(new Date('2026-06-25T00:00:00.000Z'));
  });

  it('a date with a non-midnight time still becomes midnight-UTC the following day — the whole calendar day is included regardless of the given time', () => {
    expect(
      endOfCalendarDayExclusive(new Date('2026-06-24T15:30:00.000Z')),
    ).toEqual(new Date('2026-06-25T00:00:00.000Z'));
  });

  it('crosses a month boundary correctly', () => {
    expect(
      endOfCalendarDayExclusive(new Date('2026-06-30T09:00:00.000Z')),
    ).toEqual(new Date('2026-07-01T00:00:00.000Z'));
  });
});

/** A clock time in Tehran on 1405/10/16. */
const tehran = (time: string) => new Date(`2027-01-06T${time}:00+03:30`);

/** One entry per row, on that day. */
async function entries(
  ...rows: readonly [time: string, actor: string, type?: AuditRecordType][]
): Promise<InMemoryAuditLogRepository> {
  const repository = new InMemoryAuditLogRepository();
  for (const [time, actorName, recordType] of rows) {
    await repository.record({
      occurredAt: tehran(time),
      actorId: actorName,
      actorName,
      recordType: recordType ?? AuditRecordType.User,
      recordId: `${actorName} ${time}`,
      action: AuditAction.Registered,
      changes: [],
      subject: null,
    });
  }
  return repository;
}

function makeSut(
  repository: InMemoryAuditLogRepository,
  calendar = new InMemoryShiftCalendarReader(),
): ListAuditLogHandler {
  return new ListAuditLogHandler(repository, calendar);
}

// A daily BOM's entry and a pro-forma's, at one instant.
async function bomAndProformaEntries(): Promise<InMemoryAuditLogRepository> {
  const repository = new InMemoryAuditLogRepository();
  for (const recordType of [AuditRecordType.Bom, AuditRecordType.Proforma]) {
    await repository.record({
      occurredAt: new Date('2026-06-24T10:00:00.000Z'),
      actorId: 'actor-1',
      actorName: 'کریمی',
      recordType,
      recordId: `${recordType}-1`,
      action: AuditAction.Approved,
      changes: [],
      subject: null,
    });
  }
  return repository;
}

describe('ListAuditLogHandler', () => {
  it("passes an entry occurring at 10:00 through a 'to' filter given as 00:00 the same day — the acceptance scenario this day-boundary logic exists for", async () => {
    const auditLogRepository = new InMemoryAuditLogRepository();
    await auditLogRepository.record({
      occurredAt: new Date('2026-06-24T10:00:00.000Z'),
      actorId: 'actor-1',
      actorName: 'Nikrooz',
      recordType: AuditRecordType.Bom,
      recordId: 'bom-1',
      action: AuditAction.Edited,
      changes: [],
    });
    const sut = makeSut(auditLogRepository);

    const result = await sut.execute(
      new ListAuditLogQuery(1, 20, {
        to: new Date('2026-06-24T00:00:00.000Z'),
      }),
    );

    expect(result.total).toBe(1);
    expect(result.items[0].recordId).toBe('bom-1');
  });

  it("excludes an entry occurring the day after a 'to' filter's calendar day", async () => {
    const auditLogRepository = new InMemoryAuditLogRepository();
    await auditLogRepository.record({
      occurredAt: new Date('2026-06-25T00:00:01.000Z'),
      actorId: 'actor-1',
      actorName: 'Nikrooz',
      recordType: AuditRecordType.Bom,
      recordId: 'bom-1',
      action: AuditAction.Edited,
      changes: [],
    });
    const sut = makeSut(auditLogRepository);

    const result = await sut.execute(
      new ListAuditLogQuery(1, 20, {
        to: new Date('2026-06-24T00:00:00.000Z'),
      }),
    );

    expect(result.total).toBe(0);
  });

  it('AND-combines actors, recordId and a from/to date range', async () => {
    const auditLogRepository = new InMemoryAuditLogRepository();
    await auditLogRepository.record({
      occurredAt: new Date('2026-06-24T09:00:00.000Z'),
      actorId: 'actor-1',
      actorName: 'Mostafa',
      recordType: AuditRecordType.StandardBom,
      recordId: 'standard-bom-1',
      action: AuditAction.Edited,
      changes: [],
    });
    await auditLogRepository.record({
      occurredAt: new Date('2026-06-24T09:05:00.000Z'),
      actorId: 'actor-2',
      actorName: 'Yashar',
      recordType: AuditRecordType.StandardBom,
      recordId: 'standard-bom-1',
      action: AuditAction.Deleted,
      changes: [],
    });
    const sut = makeSut(auditLogRepository);

    const result = await sut.execute(
      new ListAuditLogQuery(1, 20, {
        actors: ['Mostafa'],
        recordId: 'standard-bom-1',
        from: new Date('2026-06-01T00:00:00.000Z'),
        to: new Date('2026-06-30T00:00:00.000Z'),
      }),
    );

    expect(result.total).toBe(1);
    expect(result.items[0].actorName).toBe('Mostafa');
  });

  it('matches any of several selected actors, record types and actions', async () => {
    const auditLogRepository = new InMemoryAuditLogRepository();
    const base = {
      occurredAt: new Date('2026-06-24T09:00:00.000Z'),
      actorId: 'a',
      recordId: 'r',
      changes: [],
    };
    await auditLogRepository.record({
      ...base,
      actorName: 'Mostafa',
      recordType: AuditRecordType.Bom,
      action: AuditAction.Edited,
    });
    await auditLogRepository.record({
      ...base,
      actorName: 'Yashar',
      recordType: AuditRecordType.User,
      action: AuditAction.Edited,
    });
    await auditLogRepository.record({
      ...base,
      actorName: 'Sina',
      recordType: AuditRecordType.Bom,
      action: AuditAction.Deleted,
    });
    const sut = makeSut(auditLogRepository);

    const result = await sut.execute(
      new ListAuditLogQuery(1, 20, {
        actors: ['Mostafa', 'Yashar'],
        recordTypes: [AuditRecordType.Bom, AuditRecordType.User],
        actions: [AuditAction.Edited],
      }),
    );

    expect(
      result.items
        .map((item) => item.actorName)
        .toSorted((a, b) => a.localeCompare(b)),
    ).toEqual(['Mostafa', 'Yashar']);
  });

  it('keeps an empty multi-value filter as match-nothing, distinct from an absent one', async () => {
    const auditLogRepository = new InMemoryAuditLogRepository();
    await auditLogRepository.record({
      occurredAt: new Date('2026-06-24T09:00:00.000Z'),
      actorId: 'a',
      actorName: 'Mostafa',
      recordType: AuditRecordType.Bom,
      recordId: 'r',
      action: AuditAction.Edited,
      changes: [],
    });
    const sut = makeSut(auditLogRepository);

    const none = await sut.execute(
      new ListAuditLogQuery(1, 20, { actors: [] }),
    );
    const all = await sut.execute(new ListAuditLogQuery(1, 20, {}));

    expect(none.total).toBe(0);
    expect(all.total).toBe(1);
  });

  it('maps each entry to the read model, formatting occurredAt as an ISO string', async () => {
    const auditLogRepository = new InMemoryAuditLogRepository();
    await auditLogRepository.record({
      occurredAt: new Date('2026-06-22T04:00:00.000Z'),
      actorId: 'actor-1',
      actorName: 'Yashar',
      recordType: AuditRecordType.User,
      recordId: 'user-1',
      action: AuditAction.Deleted,
      changes: [],
    });
    const sut = makeSut(auditLogRepository);

    const result = await sut.execute(new ListAuditLogQuery(1, 20, {}));

    expect(result.items).toEqual([
      {
        id: 'entry-0',
        occurredAt: '2026-06-22T04:00:00.000Z',
        actorName: 'Yashar',
        recordType: AuditRecordType.User,
        recordId: 'user-1',
        action: AuditAction.Deleted,
        shift: null,
      },
    ]);
  });

  it('lists no entries when none match', async () => {
    const sut = makeSut(new InMemoryAuditLogRepository());

    const result = await sut.execute(new ListAuditLogQuery(1, 20, {}));

    expect(result).toEqual({ items: [], total: 0 });
  });

  it('passes page and pageSize through to the repository unchanged', async () => {
    const auditLogRepository = new InMemoryAuditLogRepository();
    const sut = makeSut(auditLogRepository);

    await sut.execute(new ListAuditLogQuery(2, 10, {}));

    expect(auditLogRepository.lastSearchCriteria?.page).toBe(2);
    expect(auditLogRepository.lastSearchCriteria?.pageSize).toBe(10);
  });

  describe('pro-forma entries (finance)', () => {
    it('are listed for the System Admin', async () => {
      const sut = makeSut(await bomAndProformaEntries());

      const result = await sut.execute(
        new ListAuditLogQuery(1, 20, {}, Role.SystemAdmin),
      );

      expect(result.items.map((item) => item.recordType)).toEqual([
        AuditRecordType.Proforma,
        AuditRecordType.Bom,
      ]);
      expect(result.total).toBe(2);
    });

    it('are never listed for the Factory Manager, even when filtered for', async () => {
      const sut = makeSut(await bomAndProformaEntries());

      const unfiltered = await sut.execute(
        new ListAuditLogQuery(1, 20, {}, Role.FactoryManager),
      );
      const filtered = await sut.execute(
        new ListAuditLogQuery(
          1,
          20,
          { recordTypes: [AuditRecordType.Proforma] },
          Role.FactoryManager,
        ),
      );

      expect(unfiltered.items.map((item) => item.recordType)).toEqual([
        AuditRecordType.Bom,
      ]);
      expect(unfiltered.total).toBe(1);
      expect(filtered.items).toEqual([]);
      expect(filtered.total).toBe(0);
    });

    it('are hidden when the reader is not known', async () => {
      const sut = makeSut(await bomAndProformaEntries());

      const result = await sut.execute(new ListAuditLogQuery(1, 20, {}));

      expect(result.total).toBe(1);
    });
  });

  describe('the shift of each entry', () => {
    // 1405/10/16 (2027-01-06), closed around noon and again after 20:00.
    const DAY = '1405/10/16';
    const calendar = () =>
      new InMemoryShiftCalendarReader([
        {
          date: DAY,
          name: 'صبح',
          start: tehran('06:00'),
          end: tehran('12:00'),
        },
        {
          date: DAY,
          name: 'تعطیل',
          start: tehran('12:00'),
          end: tehran('14:00'),
        },
        {
          date: DAY,
          name: 'عصر',
          start: tehran('14:00'),
          end: tehran('20:00'),
        },
        {
          date: DAY,
          name: 'تعطیل',
          start: tehran('20:00'),
          end: tehran('23:00'),
        },
      ]);

    it('is given in the order of the list, null where the calendar has none', async () => {
      const sut = makeSut(
        await entries(['05:00', 'یاشار'], ['08:00', 'سینا'], ['13:00', 'مینا']),
        calendar(),
      );

      const { items } = await sut.execute(new ListAuditLogQuery(1, 20, {}));

      expect(items.map(({ actorName, shift }) => [actorName, shift])).toEqual([
        ['مینا', { date: DAY, name: 'تعطیل' }],
        ['سینا', { date: DAY, name: 'صبح' }],
        ['یاشار', null],
      ]);
    });

    it('is asked for once for the whole page, and only for that page', async () => {
      const reader = calendar();
      const sut = makeSut(
        await entries(['07:00', 'یاشار'], ['08:00', 'سینا'], ['13:00', 'مینا']),
        reader,
      );

      await sut.execute(new ListAuditLogQuery(1, 2, {}));

      expect(reader.shiftsAskedFor).toEqual([
        [tehran('13:00'), tehran('08:00')],
      ]);
    });

    it('is not asked for when the page is empty', async () => {
      const reader = calendar();

      await makeSut(new InMemoryAuditLogRepository(), reader).execute(
        new ListAuditLogQuery(1, 20, {}),
      );

      expect(reader.shiftsAskedFor).toEqual([]);
    });

    it('filters together with the user and the date range', async () => {
      const sut = makeSut(
        await entries(
          ['08:00', 'یاشار'],
          ['09:00', 'سینا'],
          ['15:00', 'یاشار'],
        ),
        calendar(),
      );
      const shifts = [{ date: DAY, name: 'صبح' }];

      const ofUser = await sut.execute(
        new ListAuditLogQuery(1, 20, { shifts, actors: ['یاشار'] }),
      );
      const ofLaterHours = await sut.execute(
        new ListAuditLogQuery(1, 20, { shifts, from: tehran('08:30') }),
      );

      expect(ofUser.items.map(({ recordId }) => recordId)).toEqual([
        'یاشار 08:00',
      ]);
      expect(ofUser.total).toBe(1);
      expect(ofLaterHours.items.map(({ recordId }) => recordId)).toEqual([
        'سینا 09:00',
      ]);
      expect(ofLaterHours.total).toBe(1);
    });

    it('filters by any of several shifts, together with the other filters', async () => {
      const sut = makeSut(
        await entries(
          ['08:00', 'یاشار'],
          ['09:00', 'سینا'],
          ['13:00', 'یاشار'],
          ['15:00', 'یاشار'],
        ),
        calendar(),
      );

      const result = await sut.execute(
        new ListAuditLogQuery(1, 20, {
          shifts: [
            { date: DAY, name: 'عصر' },
            { date: DAY, name: 'صبح' },
          ],
          actors: ['یاشار'],
        }),
      );

      expect(result.items.map(({ recordId }) => recordId)).toEqual([
        'یاشار 15:00',
        'یاشار 08:00',
      ]);
      expect(result.total).toBe(2);
    });

    it('filters to an empty list for no shift at all', async () => {
      const sut = makeSut(await entries(['08:00', 'یاشار']), calendar());

      const result = await sut.execute(
        new ListAuditLogQuery(1, 20, { shifts: [] }),
      );

      expect(result).toEqual({ items: [], total: 0 });
    });

    it('asks for no windows when no shift filter is given', async () => {
      const reader = calendar();
      const windowsOf = jest.spyOn(reader, 'windowsOf');
      const sut = makeSut(await entries(['08:00', 'یاشار']), reader);

      await sut.execute(new ListAuditLogQuery(1, 20, {}));

      expect(windowsOf).not.toHaveBeenCalled();
    });

    it('filters by every stretch of the day with that name', async () => {
      const sut = makeSut(
        await entries(['13:00', 'یاشار'], ['14:00', 'سینا'], ['21:00', 'مینا']),
        calendar(),
      );

      const result = await sut.execute(
        new ListAuditLogQuery(1, 20, {
          shifts: [{ date: DAY, name: 'تعطیل' }],
        }),
      );

      expect(result.items.map(({ actorName }) => actorName)).toEqual([
        'مینا',
        'یاشار',
      ]);
      expect(result.total).toBe(2);
    });

    it('filters to an empty list for a shift the calendar does not have', async () => {
      const sut = makeSut(await entries(['08:00', 'یاشار']), calendar());

      const result = await sut.execute(
        new ListAuditLogQuery(1, 20, { shifts: [{ date: DAY, name: 'شب' }] }),
      );

      expect(result).toEqual({ items: [], total: 0 });
    });

    it('never brings finance entries to the Factory Manager when filtered by', async () => {
      const sut = makeSut(
        await entries(
          ['08:00', 'یاشار', AuditRecordType.Bom],
          ['09:00', 'یاشار', AuditRecordType.Proforma],
        ),
        calendar(),
      );

      const result = await sut.execute(
        new ListAuditLogQuery(
          1,
          20,
          { shifts: [{ date: DAY, name: 'صبح' }] },
          Role.FactoryManager,
        ),
      );

      expect(result.items.map(({ recordType }) => recordType)).toEqual([
        AuditRecordType.Bom,
      ]);
      expect(result.total).toBe(1);
    });
  });
});
