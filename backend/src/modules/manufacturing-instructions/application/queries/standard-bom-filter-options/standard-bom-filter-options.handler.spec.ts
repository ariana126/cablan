import {
  StandardBomExportRecord,
  StandardBomFilterOptionsRecord,
  StandardBomReportRepository,
  StandardBomReportSearchResult,
} from '@manufacturing-instructions/application/service/standard-bom-report.repository';

import { StandardBomFilterOptionsHandler } from './standard-bom-filter-options.handler';

describe('StandardBomFilterOptionsHandler', () => {
  it('returns every distinct filterable value as a read model', async () => {
    const repository = new InMemoryStandardBomReportRepository();
    repository.respondToFilterOptionsWith({
      activeStatuses: [true, false],
      productNames: ['Product 1'],
      componentNames: ['Core', 'Sheath'],
      miCodes: ['1001', '1002'],
    });
    const sut = new StandardBomFilterOptionsHandler(repository);

    const result = await sut.execute();

    expect(result).toEqual({
      activeStatuses: [true, false],
      productNames: ['Product 1'],
      componentNames: ['Core', 'Sheath'],
      miCodes: ['1001', '1002'],
    });
  });

  it('never returns a weight field', async () => {
    const repository = new InMemoryStandardBomReportRepository();
    const sut = new StandardBomFilterOptionsHandler(repository);

    const result = await sut.execute();

    expect(result).not.toHaveProperty('weights');
  });
});

class InMemoryStandardBomReportRepository extends StandardBomReportRepository {
  private filterOptionsResult: StandardBomFilterOptionsRecord = {
    activeStatuses: [],
    productNames: [],
    componentNames: [],
    miCodes: [],
  };

  respondToFilterOptionsWith(result: StandardBomFilterOptionsRecord): void {
    this.filterOptionsResult = result;
  }

  filterOptions(): Promise<StandardBomFilterOptionsRecord> {
    return Promise.resolve(this.filterOptionsResult);
  }

  search(): Promise<StandardBomReportSearchResult> {
    return Promise.resolve({ items: [], total: 0 });
  }

  exportRecords(): Promise<StandardBomExportRecord[]> {
    return Promise.resolve([]);
  }
}
