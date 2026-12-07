import { StandardBomReportRepository } from '@manufacturing-instructions/application/service/standard-bom-report.repository';

import { ReportStandardBomsHandler } from './report-standard-boms.handler';
import { ReportStandardBomsQuery } from './report-standard-boms.query';

describe('ReportStandardBomsHandler', () => {
  it('passes page, pageSize and filters through to the repository', async () => {
    const repository = {
      search: jest.fn().mockResolvedValue({ items: [], total: 0 }),
    };
    const sut = new ReportStandardBomsHandler(
      repository as unknown as StandardBomReportRepository,
    );

    await sut.execute(
      new ReportStandardBomsQuery(
        2,
        10,
        'search',
        [true],
        ['محصول۱'],
        ['جز۱'],
        ['1002'],
        'productName',
        'asc',
      ),
    );

    expect(repository.search).toHaveBeenCalledWith({
      page: 2,
      pageSize: 10,
      filters: {
        activeStatuses: [true],
        productNames: ['محصول۱'],
        componentNames: ['جز۱'],
        miCodes: ['1002'],
      },
      sortBy: 'productName',
      sortDir: 'asc',
    });
  });

  it('maps repository result to a report page', async () => {
    const repository = {
      search: jest.fn().mockResolvedValue({
        items: [
          {
            id: 'bom-1',
            miCode: '1234',
            productName: 'کابل شبکه U/UTP 0.42 LEGRAND',
            active: true,
            manufacturingInstructionId: 'mi-1',
            registeredAt: new Date('2026-11-02T08:00:00.000Z'),
            isCurrent: true,
          },
          {
            id: 'bom-2',
            miCode: '5678',
            productName: 'کابل برق NYY 3x2.5',
            active: false,
            manufacturingInstructionId: 'mi-2',
            registeredAt: new Date('2026-11-01T08:00:00.000Z'),
            isCurrent: false,
          },
        ],
        total: 2,
      }),
    };
    const sut = new ReportStandardBomsHandler(
      repository as unknown as StandardBomReportRepository,
    );

    const result = await sut.execute(new ReportStandardBomsQuery(0, 10));

    expect(result.items).toHaveLength(2);
    expect(result.total).toBe(2);
    expect(result.items[0].miCode).toBe('1234');
    expect(result.items[1].active).toBe(false);
    expect(result.items[0]).toMatchObject({
      manufacturingInstructionId: 'mi-1',
      registeredAt: '2026-11-02T08:00:00.000Z',
      isCurrent: true,
    });
    expect(result.items[1].isCurrent).toBe(false);
  });

  it('returns empty page when no results', async () => {
    const repository = {
      search: jest.fn().mockResolvedValue({ items: [], total: 0 }),
    };
    const sut = new ReportStandardBomsHandler(
      repository as unknown as StandardBomReportRepository,
    );

    const result = await sut.execute(new ReportStandardBomsQuery(0, 10));

    expect(result.items).toHaveLength(0);
    expect(result.total).toBe(0);
  });
});
