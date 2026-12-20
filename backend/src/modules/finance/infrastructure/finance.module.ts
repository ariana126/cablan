import { CommandHandlers } from '@finance/application/commands';
import { QueryHandlers } from '@finance/application/queries';
import { ProformaStatusReader } from '@finance/application/service/proforma-status.reader';
import { FINANCE_START_DATES } from '@finance/domain/service/finance-start-dates.port';
import { ProformaStatusRepository } from '@finance/domain/service/proforma-status.repository';
import { SALES_DOCUMENTS } from '@finance/domain/service/sales-documents.port';
import { Controllers } from '@finance/infrastructure/http/controllers';
import { DynamicModule, Module, Provider } from '@nestjs/common';

import { ConfiguredFinanceStartDates } from './configured-finance-start-dates';
import { FinanceSettings } from './finance-settings';
import { NosaSalesDocuments } from './nosa/nosa-sales-documents';
import { PrismaProformaStatusReader } from './persistence/proforma-status.reader';
import { PrismaProformaStatusRepository } from './persistence/proforma-status.repository';
import { InMemorySalesDocuments } from './testing/in-memory-sales-documents';
import { SettableFinanceStartDates } from './testing/settable-finance-start-dates';

/**
 * The finance slice (ADR 0012). `AppModule` imports it only while
 * `FINANCE_ENABLED` is on, so with it off no `/finance` route exists (404)
 * and nothing here — Nosa least of all — is ever constructed. Its own
 * records (pro-forma statuses) are in Postgres, through the global Prisma
 * and transaction modules; its moves' events reach the audit log through
 * the global dispatcher.
 */
@Module({})
export class FinanceModule {
  static register(settings: FinanceSettings): DynamicModule {
    return {
      module: FinanceModule,
      controllers: [...Controllers],
      providers: [
        ...CommandHandlers,
        ...QueryHandlers,
        {
          provide: ProformaStatusRepository,
          useClass: PrismaProformaStatusRepository,
        },
        { provide: ProformaStatusReader, useClass: PrismaProformaStatusReader },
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
