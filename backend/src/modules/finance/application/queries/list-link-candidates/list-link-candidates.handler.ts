import { ProformaNotFound } from '@finance/application/exceptions';
import { endingFactsOf } from '@finance/application/service/ending-facts';
import {
  ProformaLinkReader,
  ProformaLinkRow,
} from '@finance/application/service/proforma-link.reader';
import { ProformaStatusReader } from '@finance/application/service/proforma-status.reader';
import { ProformaStatus } from '@finance/domain/proforma-status.aggregate';
import {
  FINANCE_START_DATES,
  type FinanceStartDates,
} from '@finance/domain/service/finance-start-dates.port';
import { ObligationSettlements } from '@finance/domain/service/obligation-settlements.port';
import { ProformaStatusRepository } from '@finance/domain/service/proforma-status.repository';
import {
  SALES_DOCUMENTS,
  type SalesDocuments,
} from '@finance/domain/service/sales-documents.port';
import { EndingFacts } from '@finance/domain/value/proforma-ending';
import { closesCircle, isReplaced } from '@finance/domain/value/proforma-link';
import { ProformaStatusName } from '@finance/domain/value/proforma-status-name';
import { ProformaSummary } from '@finance/domain/value/proforma-summary';
import { SettledObligations } from '@finance/domain/value/settled-obligations';
import { UnitOfWork } from '@framework/application';
import { Inject } from '@nestjs/common';
import { IQueryHandler, QueryHandler } from '@nestjs/cqrs';

import { endingReading } from '../ending-reading';
import { newestProformaFirst } from '../newest-proforma-first';
import { LinkCandidate } from '../proforma-link.read-model';
import { ListLinkCandidatesQuery } from './list-link-candidates.query';

/**
 * What a new pro-forma may be linked to (area 7b, design §5.6): every other
 * pro-forma of its customer from the start date on, newest first, with how a
 * replacement would end it and what stops either kind — in the order the
 * write checks them. One read of the sales data's pro-formas, one of its
 * linked invoices, and one of the receipts paying them, when there is any.
 * The full record is loaded of an approved one alone: any other has nothing
 * to free. A pro-forma with no detail code has none.
 */
@QueryHandler(ListLinkCandidatesQuery)
export class ListLinkCandidatesHandler implements IQueryHandler<ListLinkCandidatesQuery> {
  constructor(
    @Inject(SALES_DOCUMENTS) private readonly salesDocuments: SalesDocuments,
    @Inject(FINANCE_START_DATES) private readonly startDates: FinanceStartDates,
    private readonly statuses: ProformaStatusRepository,
    private readonly rows: ProformaStatusReader,
    private readonly links: ProformaLinkReader,
    private readonly settlements: ObligationSettlements,
    private readonly unitOfWork: UnitOfWork,
  ) {}

  async execute(query: ListLinkCandidatesQuery): Promise<LinkCandidate[]> {
    const start = this.startDates.current();
    const answered = await this.salesDocuments.proformasSince(start);
    const proformas = answered.filter(({ date }) => start.includes(date));
    const holder = proformas.find(
      ({ reference }) => reference === query.reference,
    );
    if (holder === undefined) throw new ProformaNotFound(query.reference);
    const code = holder.customer?.detailCode;
    if (code === undefined) return [];
    const candidates = proformas
      .filter(
        ({ reference, customer }) =>
          reference !== holder.reference && customer?.detailCode === code,
      )
      .toSorted(newestProformaFirst);
    if (candidates.length === 0) return [];
    const invoices = await this.salesDocuments.invoicesLinkedSince(start);
    const { inForce, statuses, approved, settlements } =
      await this.unitOfWork.readOnSnapshot(() =>
        this.financeRecordsOf(candidates),
      );
    const paying = SettledObligations.of(settlements).receiptReferences();
    const receipts =
      paying.length === 0
        ? []
        : await this.salesDocuments.receiptsByReferences(paying);
    return candidates.map((proforma) => {
      const { reference } = proforma;
      return candidateOf(proforma, {
        status: statuses.get(reference) ?? 'awaiting',
        record: approved.get(reference) ?? ProformaStatus.untouched(reference),
        facts: endingFactsOf(
          proforma,
          invoices.filter((each) => each.proformaReference === reference),
          SettledObligations.of(
            settlements.filter(({ source }) => source.reference === reference),
          ),
          receipts,
        ),
        holder: holder.reference,
        inForce,
      });
    });
  }

  /**
   * Everything taken from finance's own tables, to be read on one snapshot:
   * a close or a reopen writes the record and the account's settlements
   * together, and half of it makes no sense. The sales data is read before
   * and after, never inside.
   */
  private async financeRecordsOf(candidates: readonly ProformaSummary[]) {
    const settlements = await this.settlements.activeOn(
      candidates.map(({ reference }) => ({ document: 'proforma', reference })),
    );
    const inForce = await this.links.inForce();
    const current = await this.rows.currentStatuses();
    const statuses = new Map(
      current.map(({ reference, status }) => [reference, status]),
    );
    const approved = new Map<string, ProformaStatus>();
    for (const { reference } of candidates) {
      if (statuses.get(reference) !== 'approved') continue;
      const record = await this.statuses.find(reference);
      if (record !== null) approved.set(reference, record);
    }
    return { settlements, inForce, statuses, approved };
  }
}

/** One candidate; `record` is loaded for an approved one, and stands untouched for any other. */
function candidateOf(
  proforma: ProformaSummary,
  {
    status,
    record,
    facts,
    holder,
    inForce,
  }: {
    readonly status: ProformaStatusName;
    readonly record: ProformaStatus;
    readonly facts: EndingFacts;
    readonly holder: string;
    readonly inForce: readonly ProformaLinkRow[];
  },
): LinkCandidate {
  const { reference, number, date, finalAmount } = proforma;
  const circular = closesCircle(inForce, holder, reference);
  const ended = status === 'void' || status === 'closed';
  const move = ended ? null : record.endingWhenReplaced();
  return {
    reference,
    number,
    date,
    finalAmount,
    status,
    replacement: {
      endsAs: move === 'close' ? 'closed' : move,
      ending:
        move === null
          ? null
          : endingReading(record, record.endingBy(move, facts)),
      refusal: circular
        ? 'circular'
        : replacementRefusal(isReplaced(inForce, reference)),
    },
    addOn: {
      refusal: circular ? 'circular' : addOnRefusal(status),
    },
  };
}

function replacementRefusal(replaced: boolean): 'already-replaced' | null {
  return replaced ? 'already-replaced' : null;
}

function addOnRefusal(status: ProformaStatusName): 'void' | null {
  return status === 'void' ? 'void' : null;
}
