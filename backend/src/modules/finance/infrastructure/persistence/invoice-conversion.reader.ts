import { InvoiceConversionReader } from '@finance/application/service/invoice-conversion.reader';
import { PrismaService } from '@framework/infrastructure';
import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';

/** (Area 3b) an invoice's active conversions, on `txHost.tx`: a write reads them inside its transaction, under the invoice's lock. */
@Injectable()
export class PrismaInvoiceConversionReader extends InvoiceConversionReader {
  constructor(
    private readonly txHost: TransactionHost<
      TransactionalAdapterPrisma<PrismaService>
    >,
  ) {
    super();
  }

  async activeAmountOf(invoiceReference: string): Promise<bigint> {
    const { _sum: sum } =
      await this.txHost.tx.proformaInvoiceConversion.aggregate({
        where: { invoiceReference, undoneAt: null },
        _sum: { invoiceAmount: true },
      });
    return sum.invoiceAmount ?? 0n;
  }
}
