import { CommandHandlers } from '@finance/application/commands';
import { QueryHandlers } from '@finance/application/queries';
import { CustomerAccountReader } from '@finance/application/service/customer-account.reader';
import { InvoiceAgreementReader } from '@finance/application/service/invoice-agreement.reader';
import { InvoiceConversionReader } from '@finance/application/service/invoice-conversion.reader';
import { ProformaLinkReader } from '@finance/application/service/proforma-link.reader';
import { ProformaObligationReader } from '@finance/application/service/proforma-obligation.reader';
import { ProformaStatusReader } from '@finance/application/service/proforma-status.reader';
import { ReturnDecisionReader } from '@finance/application/service/return-decision.reader';
import { CustomerAccountRepository } from '@finance/domain/service/customer-account.repository';
import { FINANCE_START_DATES } from '@finance/domain/service/finance-start-dates.port';
import { InvoiceAgreementRepository } from '@finance/domain/service/invoice-agreement.repository';
import { ObligationSettlements } from '@finance/domain/service/obligation-settlements.port';
import { ProformaStatusRepository } from '@finance/domain/service/proforma-status.repository';
import { SALES_DOCUMENTS } from '@finance/domain/service/sales-documents.port';
import { Controllers } from '@finance/infrastructure/http/controllers';
import { DynamicModule, Module, Provider } from '@nestjs/common';

import { ConfiguredFinanceStartDates } from './configured-finance-start-dates';
import { FinanceSettings } from './finance-settings';
import { NosaSalesDocuments } from './nosa/nosa-sales-documents';
import { PrismaCustomerAccountReader } from './persistence/customer-account.reader';
import { PrismaCustomerAccountRepository } from './persistence/customer-account.repository';
import { PrismaInvoiceAgreementReader } from './persistence/invoice-agreement.reader';
import { PrismaInvoiceAgreementRepository } from './persistence/invoice-agreement.repository';
import { PrismaInvoiceConversionReader } from './persistence/invoice-conversion.reader';
import { PrismaObligationSettlements } from './persistence/obligation-settlements';
import { PrismaProformaLinkReader } from './persistence/proforma-link.reader';
import { PrismaProformaObligationReader } from './persistence/proforma-obligation.reader';
import { PrismaProformaStatusReader } from './persistence/proforma-status.reader';
import { PrismaProformaStatusRepository } from './persistence/proforma-status.repository';
import { PrismaReturnDecisionReader } from './persistence/return-decision.reader';
import { InMemorySalesDocuments } from './testing/in-memory-sales-documents';
import { SettableFinanceStartDates } from './testing/settable-finance-start-dates';

/**
 * The finance slice (ADR 0012). `AppModule` imports it only while
 * `FINANCE_ENABLED` is on, so with it off no `/finance` route exists (404)
 * and nothing here — Nosa least of all — is ever constructed. Its own
 * records (pro-forma statuses) are in Postgres, through the global Prisma
 * and transaction modules; its moves' events reach the audit log through
 * the global dispatcher. Area 4's customer accounts are its records too;
 * their writes serialise per customer on Postgres advisory locks through the
 * global `UnitOfWork`, and an invoice's agreement (area 3b) per invoice.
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
        {
          provide: CustomerAccountRepository,
          useClass: PrismaCustomerAccountRepository,
        },
        {
          provide: CustomerAccountReader,
          useClass: PrismaCustomerAccountReader,
        },
        {
          provide: ProformaObligationReader,
          useClass: PrismaProformaObligationReader,
        },
        {
          provide: ObligationSettlements,
          useClass: PrismaObligationSettlements,
        },
        {
          provide: InvoiceAgreementRepository,
          useClass: PrismaInvoiceAgreementRepository,
        },
        {
          provide: InvoiceAgreementReader,
          useClass: PrismaInvoiceAgreementReader,
        },
        {
          provide: InvoiceConversionReader,
          useClass: PrismaInvoiceConversionReader,
        },
        {
          provide: ReturnDecisionReader,
          useClass: PrismaReturnDecisionReader,
        },
        {
          provide: ProformaLinkReader,
          useClass: PrismaProformaLinkReader,
        },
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
