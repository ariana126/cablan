import { QueryHandlers } from '@finance/application/queries';
import { FINANCE_START_DATES } from '@finance/domain/service/finance-start-dates.port';
import { SALES_DOCUMENTS } from '@finance/domain/service/sales-documents.port';
import { Controllers } from '@finance/infrastructure/http/controllers';
import { DynamicModule, Module, Provider } from '@nestjs/common';

import { ConfiguredFinanceStartDates } from './configured-finance-start-dates';
import { FinanceSettings } from './finance-settings';
import { NosaSalesDocuments } from './nosa/nosa-sales-documents';
import { InMemorySalesDocuments } from './testing/in-memory-sales-documents';
import { SettableFinanceStartDates } from './testing/settable-finance-start-dates';

/**
 * The finance slice (ADR 0012). `AppModule` imports it only while
 * `FINANCE_ENABLED` is on, so with it off no `/finance` route exists (404)
 * and nothing here — Nosa least of all — is ever constructed.
 */
@Module({})
export class FinanceModule {
  static register(settings: FinanceSettings): DynamicModule {
    return {
      module: FinanceModule,
      controllers: [...Controllers],
      providers: [
        ...QueryHandlers,
        ...startDateProviders(settings),
        ...salesDocumentProviders(settings),
      ],
      exports: settings.testStack
        ? [InMemorySalesDocuments, SettableFinanceStartDates]
        : [],
    };
  }
}

function startDateProviders(settings: FinanceSettings): Provider[] {
  if (settings.testStack) {
    return [
      {
        provide: SettableFinanceStartDates,
        useValue: new SettableFinanceStartDates(settings.startDate),
      },
      { provide: FINANCE_START_DATES, useExisting: SettableFinanceStartDates },
    ];
  }
  return [
    {
      provide: FINANCE_START_DATES,
      useValue: new ConfiguredFinanceStartDates(settings.startDate),
    },
  ];
}

function salesDocumentProviders(settings: FinanceSettings): Provider[] {
  const salesData = settings.salesData;
  if (salesData.source === 'nosa') {
    return [
      {
        provide: SALES_DOCUMENTS,
        useFactory: () => new NosaSalesDocuments(salesData.connection),
      },
    ];
  }
  return [
    { provide: InMemorySalesDocuments, useValue: new InMemorySalesDocuments() },
    { provide: SALES_DOCUMENTS, useExisting: InMemorySalesDocuments },
  ];
}
