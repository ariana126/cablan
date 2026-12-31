import { BomExportResult } from '@boms/application/queries/export-boms/bom-export.read-model';
import { ExportBomsQuery } from '@boms/application/queries/export-boms/export-boms.query';
import { GetProductDailyBomsQuery } from '@boms/application/queries/get-product-daily-boms/get-product-daily-boms.query';
import { ListDashboardProductsQuery } from '@boms/application/queries/list-dashboard-products/list-dashboard-products.query';
import { ReportBomsQuery } from '@boms/application/queries/report-boms/report-boms.query';
import { StubQueryBus } from '@boms/application/support/stub-query-bus';
import { BomExportFormat } from '@boms/infrastructure/spreadsheet/bom-export-grid';
import { DisplayNameProvider, UserRoleProvider } from '@framework/domain';
import { CommandBus, QueryBus } from '@nestjs/cqrs';

import { BomController } from './bom/bom.controller';
import { BomDashboardController } from './bom-dashboard/bom-dashboard.controller';

const SHIFTS = [{ date: '1403/05/01', name: 'صبح' }];

// The one thing no other spec covers: each route hands the body's shifts to
// its query as they came.
describe('the daily-BOM reads’ shift filter', () => {
  let queryBus: StubQueryBus;
  let bom: BomController;
  let dashboard: BomDashboardController;

  beforeEach(() => {
    queryBus = new StubQueryBus();
    queryBus.respondTo(ExportBomsQuery.name, new BomExportResult([]));
    bom = new BomController(
      {} as CommandBus,
      queryBus as unknown as QueryBus,
      {} as DisplayNameProvider,
      {} as UserRoleProvider,
    );
    dashboard = new BomDashboardController(queryBus as unknown as QueryBus);
  });

  function sentShifts(): unknown {
    const [query] = queryBus.executedQueries as (
      | ReportBomsQuery
      | ExportBomsQuery
      | ListDashboardProductsQuery
      | GetProductDailyBomsQuery
    )[];
    return query.filters.shifts;
  }

  it('reaches the report', async () => {
    await bom.report({ page: 1, pageSize: 20, filters: { shifts: SHIFTS } });

    expect(sentShifts()).toEqual(SHIFTS);
  });

  it('reaches the export', async () => {
    await bom.export({
      format: BomExportFormat.PerMaterial,
      timeZone: 'Asia/Tehran',
      filters: { shifts: SHIFTS },
    });

    expect(sentShifts()).toEqual(SHIFTS);
  });

  it('reaches the dashboard’s product list', async () => {
    await dashboard.listProducts({ shifts: SHIFTS });

    expect(sentShifts()).toEqual(SHIFTS);
  });

  it('reaches a product’s daily BOMs', async () => {
    await dashboard.listProductDailyBoms('product-1', { shifts: SHIFTS });

    expect(sentShifts()).toEqual(SHIFTS);
  });
});
