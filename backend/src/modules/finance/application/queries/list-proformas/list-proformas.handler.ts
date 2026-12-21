import { ProformaStatusReader } from '@finance/application/service/proforma-status.reader';
import {
  FINANCE_START_DATES,
  type FinanceStartDates,
} from '@finance/domain/service/finance-start-dates.port';
import {
  SALES_DOCUMENTS,
  type SalesDocuments,
} from '@finance/domain/service/sales-documents.port';
import { CalendarDate } from '@finance/domain/value/calendar-date.vo';
import { LinkedInvoice } from '@finance/domain/value/linked-invoice';
import {
  invoiceFlags,
  proformaFlags,
  settlementFlags,
} from '@finance/domain/value/proforma-flags';
import { ProformaSummary } from '@finance/domain/value/proforma-summary';
import { Clock } from '@framework/domain';
import { Inject } from '@nestjs/common';
import { IQueryHandler, QueryHandler } from '@nestjs/cqrs';

import { ProformaListItem } from '../proforma.read-model';
import { ListProformasQuery } from './list-proformas.query';

/**
 * The pro-formas finance sees: series 20 (the port's promise) from the start
 * date on (the domain's rule, applied here whatever the port answered),
 * newest first — by date, then by number — every status. One read of the
 * sales data's pro-formas, one of its linked invoices (area 3 — never one
 * per pro-forma) and one of the status records, matched by reference; a
 * pro-forma without a record is awaiting. Flags are as of today in Tehran
 * and, for the settlement's, the final amount the sales data reads now.
 * `SalesDataUnavailable` propagates.
 */
@QueryHandler(ListProformasQuery)
export class ListProformasHandler implements IQueryHandler<ListProformasQuery> {
  constructor(
    @Inject(SALES_DOCUMENTS) private readonly salesDocuments: SalesDocuments,
    @Inject(FINANCE_START_DATES) private readonly startDates: FinanceStartDates,
    private readonly statuses: ProformaStatusReader,
    private readonly clock: Clock,
  ) {}

  async execute(): Promise<ProformaListItem[]> {
    const start = this.startDates.current();
    const proformas = await this.salesDocuments.proformasSince(start);
    const invoices = await this.salesDocuments.invoicesLinkedSince(start);
    const rows = await this.statuses.currentStatuses();
    const linked = new Map<string, LinkedInvoice[]>();
    for (const invoice of invoices) {
      linked.set(invoice.proformaReference, [
        ...(linked.get(invoice.proformaReference) ?? []),
        invoice,
      ]);
    }
    const records = new Map(rows.map((row) => [row.reference, row]));
    const today = CalendarDate.inTehranOf(this.clock.now());
    return proformas
      .filter((proforma) => start.includes(proforma.date))
      .toSorted(newestFirst)
      .map((proforma) => {
        const record = records.get(proforma.reference);
        const status = record?.status ?? 'awaiting';
        const approvalDate = record?.approvalDate ?? null;
        return {
          proforma,
          status,
          approvalDate,
          flags: [
            ...proformaFlags(proforma, status, today),
            ...(record ? settlementFlags(record, proforma.finalAmount) : []),
            ...invoiceFlags(
              linked.get(proforma.reference) ?? [],
              record?.activeConversions ?? [],
            ),
          ],
        };
      });
  }
}

function newestFirst(left: ProformaSummary, right: ProformaSummary): number {
  if (left.date.isAfter(right.date)) return -1;
  if (left.date.isBefore(right.date)) return 1;
  return right.number.localeCompare(left.number, 'en', { numeric: true });
}
