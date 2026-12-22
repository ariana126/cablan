import {
  InvoiceAgreementReader,
  InvoiceAgreementRow,
} from '@finance/application/service/invoice-agreement.reader';
import { PrismaService } from '@framework/infrastructure';
import { Injectable } from '@nestjs/common';

import {
  INVOICE_AGREEMENT_ROW_INCLUDE,
  toAgreementRow,
} from './invoice-agreement.mapper';

/** (Area 3b) the invoices' agreements for the lists and pages, each read one query. A read side: on `PrismaService`. */
@Injectable()
export class PrismaInvoiceAgreementReader extends InvoiceAgreementReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async withTerms(): Promise<InvoiceAgreementRow[]> {
    const rows = await this.prisma.invoiceAgreementRecord.findMany({
      where: { terms: { some: {} } },
      include: INVOICE_AGREEMENT_ROW_INCLUDE,
      orderBy: { reference: 'asc' },
    });
    return rows.map((row) => toAgreementRow(row));
  }

  async of(references: readonly string[]): Promise<InvoiceAgreementRow[]> {
    if (references.length === 0) return [];
    const rows = await this.prisma.invoiceAgreementRecord.findMany({
      where: { reference: { in: [...new Set(references)] } },
      include: INVOICE_AGREEMENT_ROW_INCLUDE,
      orderBy: { reference: 'asc' },
    });
    return rows.map((row) => toAgreementRow(row));
  }
}
