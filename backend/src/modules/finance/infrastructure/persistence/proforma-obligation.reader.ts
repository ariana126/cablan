import {
  ProformaObligationReader,
  ProformaObligationRow,
} from '@finance/application/service/proforma-obligation.reader';
import { ProformaStatus } from '@finance/domain/proforma-status.aggregate';
import { PrismaService } from '@framework/infrastructure';
import { Injectable } from '@nestjs/common';

import { PROFORMA_RECORD_INCLUDE, toState } from './proforma-status.mapper';

/**
 * (Area 4) the obligations of pro-formas' records, for a customer account's
 * page and the customer list: each record read whole and its obligations
 * taken in the record's own reading order, with the invoice a conversion's
 * firm obligation came from — so the order and the titles are the
 * aggregate's, not a second rule. A read side: on `PrismaService`.
 */
@Injectable()
export class PrismaProformaObligationReader extends ProformaObligationReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async obligationsOf(
    proformaReferences: readonly string[],
  ): Promise<ProformaObligationRow[]> {
    if (proformaReferences.length === 0) return [];
    const rows = await this.prisma.proformaStatusRecord.findMany({
      where: { reference: { in: [...new Set(proformaReferences)] } },
      include: PROFORMA_RECORD_INCLUDE,
      orderBy: { reference: 'asc' },
    });
    return rows.flatMap((row) => {
      const record = ProformaStatus.fromPersistence(toState(row));
      return record.obligationsInReadingOrder().map(
        (obligation, position): ProformaObligationRow => ({
          proformaReference: row.reference,
          obligationId: obligation.id.asString(),
          termTitle: obligation.termTitle,
          kind: obligation.kind,
          active: obligation.isActive(),
          amount: obligation.amount,
          dueDate: obligation.dueDate,
          methods: obligation.methods,
          invoiceReference: record.invoiceOf(obligation),
          position,
        }),
      );
    });
  }
}
