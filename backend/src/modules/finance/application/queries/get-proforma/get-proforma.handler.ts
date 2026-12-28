import { ProformaNotFound } from '@finance/application/exceptions';
import { endingFactsOf } from '@finance/application/service/ending-facts';
import {
  ProformaLinkReader,
  ProformaLinkRow,
} from '@finance/application/service/proforma-link.reader';
import {
  ProformaStatusReader,
  ProformaStatusRow,
} from '@finance/application/service/proforma-status.reader';
import { ReturnDecisionReader } from '@finance/application/service/return-decision.reader';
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
import { CalendarDate } from '@finance/domain/value/calendar-date.vo';
import { FinanceStartDate } from '@finance/domain/value/finance-start-date.vo';
import { LinkedInvoice } from '@finance/domain/value/linked-invoice';
import {
  bouncedChequeFlags,
  ProformaFlag,
  proformaFlags,
} from '@finance/domain/value/proforma-flags';
import { isReplaced } from '@finance/domain/value/proforma-link';
import { ProformaSummary } from '@finance/domain/value/proforma-summary';
import { bounceOf, Receipt } from '@finance/domain/value/receipt';
import { ReturnDecisionView } from '@finance/domain/value/return-decision';
import {
  ActiveSettlement,
  SettledObligations,
} from '@finance/domain/value/settled-obligations';
import { UnitOfWork } from '@framework/application';
import { Clock } from '@framework/domain';
import { Inject } from '@nestjs/common';
import { IQueryHandler, QueryHandler } from '@nestjs/cqrs';

import { AccountDocuments } from '../account-obligations';
import { endingReading } from '../ending-reading';
import {
  ObligationInvoices,
  ProformaDetail,
  ProformaInvoice,
} from '../proforma.read-model';
import { ReturnPartReading } from '../return-part.read-model';
import { returnReadings, SalesReturns } from '../sales-returns';
import { settlementDetails } from '../settlement-details';
import { GetProformaQuery } from './get-proforma.query';
import {
  linksFrom,
  OtherProformas,
  ownLinkOf,
  termsProposalFor,
} from './proforma-links';

/** What finance's own tables hold of a pro-forma, all as of one moment. */
interface FinanceRecords {
  readonly record: ProformaStatus;
  readonly settlements: readonly ActiveSettlement[];
  readonly decisions: readonly ReturnDecisionView[];
  /** (Area 7) the decisions on its returns, and any its history names. */
  readonly named: readonly ReturnDecisionView[];
  /** (Area 7b) the links in force pointing at it. */
  readonly pointing: readonly ProformaLinkRow[];
  /** (Area 7b) every record, when a link or the history names another pro-forma; `null` when none does. */
  readonly records: readonly ProformaStatusRow[] | null;
}

/**
 * One pro-forma's page: its facts from the sales data now (Nosa's payment
 * terms among them), its record (or awaiting, untouched) — the moves allowed
 * now, its history newest first, its version, its terms resolved against
 * the final amount now, its deliveries and its obligations, and (area 3)
 * the invoices the sales data links to it now (one more read), and (area 4)
 * what the customer accounts settled of each firm obligation, with the
 * receipts the allocations name (one read of each, the receipts' only when
 * there is an allocation) the `customer-mismatch` flag and the bounced cheques' (area 5), and
 * (area 7) what was returned of each invoice, with its decision or proposal, and
 * (area 7b) what voiding or closing it would do, from those same reads, and
 * its links — the other pro-formas read only when it has, or had, one. Reading never
 * creates or changes an obligation. A reference not in the sales data now (series 20, from the
 * start date on) is `ProformaNotFound` — even when a record of it is kept.
 */
@QueryHandler(GetProformaQuery)
export class GetProformaHandler implements IQueryHandler<GetProformaQuery> {
  constructor(
    @Inject(SALES_DOCUMENTS) private readonly salesDocuments: SalesDocuments,
    @Inject(FINANCE_START_DATES) private readonly startDates: FinanceStartDates,
    private readonly statuses: ProformaStatusRepository,
    private readonly settlements: ObligationSettlements,
    private readonly clock: Clock,
    private readonly returnDecisions: ReturnDecisionReader,
    private readonly links: ProformaLinkReader,
    private readonly records: ProformaStatusReader,
    private readonly unitOfWork: UnitOfWork,
  ) {}

  async execute(query: GetProformaQuery): Promise<ProformaDetail> {
    const start = this.startDates.current();
    const proforma = await this.salesDocuments.proformaByReference(
      query.reference,
      start,
    );
    if (proforma === null || !start.includes(proforma.date)) {
      throw new ProformaNotFound(query.reference);
    }
    const linked = await this.salesDocuments.invoicesOfProforma(
      proforma.reference,
      start,
    );
    // By the source's own key, as `MoveProformaHandler` saves it.
    const { record, settlements, decisions, named, pointing, records } =
      await this.unitOfWork.readOnSnapshot(() =>
        this.financeRecordsOf(proforma.reference),
      );
    const settled = SettledObligations.of(settlements);
    const receipts = await this.receiptsSettling(settled);
    const today = CalendarDate.inTehranOf(this.clock.now());
    const obligations = record.obligationsInReadingOrder();
    const returns = new SalesReturns({
      start,
      parts: await this.salesDocuments.returnsSince(start),
      decisions,
      obligations: obligations.map((obligation) => ({
        source: { document: 'proforma', reference: proforma.reference },
        obligationId: obligation.id.asString(),
        termTitle: obligation.termTitle,
        active: obligation.isActive(),
        amount: obligation.amount,
        dueDate: obligation.dueDate,
        convertedInvoice: record.invoiceOf(obligation),
      })),
      settlements,
    });
    const cases = returns.ofProforma(proforma.reference);
    const invoiceNumbers = new Map(
      linked.map((invoice) => [invoice.reference, invoice.number]),
    );
    const invoiceNumberOf = (reference: string) =>
      invoiceNumbers.get(reference) ?? null;
    const readings = returnReadings(returns, cases, {
      documents: new AccountDocuments([proforma], []),
      records: [
        {
          reference: record.reference(),
          status: record.status(),
          version: record.version(),
          activeConversions: record.activeConversions(),
        },
      ],
      withTerms: new Set(),
      bounceOf: (reference) =>
        bounceOf(
          receipts.find((receipt) => receipt.reference === reference) ?? null,
        ),
      invoiceNumberOf,
    });
    const historyReturns = new Map(
      named.map((decision) => [
        decision.id,
        returns.referenceOf(decision, invoiceNumberOf),
      ]),
    );
    const facts = endingFactsOf(proforma, linked, settled, receipts);
    const endings = {
      void: record.endingBy('void', facts),
      close: record.endingBy('close', facts),
    };
    const others = await this.othersNamed(records, start);
    const invoices = invoicesOf(record, proforma, linked, readings);
    return {
      proforma,
      status: record.status(),
      approvalDate: record.approvalDate(),
      flags: [
        ...proformaFlags(proforma, record.status(), today),
        ...record.settlementFlags(proforma.finalAmount),
        ...record.invoiceFlags(linked),
        ...customerFlags(proforma, settled),
        ...bouncedChequeFlags(settled.list(), (reference) =>
          bounceOf(
            receipts.find((receipt) => receipt.reference === reference) ?? null,
          ),
        ),
        ...returns.documentFlagsOf(cases),
      ],
      allowedMoves: record.allowedMoves(
        settled,
        endings,
        isReplaced(pointing, proforma.reference),
      ),
      history: record.moves().toReversed(),
      version: record.version(),
      settlement: record.resolvedSettlement(proforma.finalAmount),
      deliveries: record.deliveries().list(),
      obligations,
      invoices,
      invoiceCount: invoices.length,
      obligationInvoices: new Map(
        obligations.flatMap((obligation): [string, ObligationInvoices][] => {
          const invoice = record.invoiceOf(obligation);
          const outInvoice = record.outInvoiceOf(obligation);
          return invoice === null && outInvoice === null
            ? []
            : [[obligation.id.asString(), { invoice, outInvoice }]];
        }),
      ),
      invoiceNumbers,
      obligationSettlements: settlementDetails(
        obligations.filter((obligation) => obligation.kind === 'firm'),
        settled,
        receipts,
        (decisionId) => historyReturns.get(decisionId)?.number ?? null,
      ),
      historyReturns,
      endings: {
        void: record.mayStart('void')
          ? endingReading(record, endings.void)
          : null,
        close: record.mayStart('close')
          ? endingReading(record, endings.close)
          : null,
      },
      link: ownLinkOf(record, others),
      linkedFrom: linksFrom(pointing, others),
      canLink: record.mayLink(proforma),
      termsProposal: termsProposalFor(record, proforma, others),
      proformaNumbers: new Map(
        others.proformas.map(({ reference, number }) => [reference, number]),
      ),
    };
  }

  /**
   * Everything the page takes from finance's own tables, to be read on one
   * snapshot: a close or a reopen writes the record and the account's
   * settlements together, and half of it makes no sense. The sales data is
   * read before and after, never inside.
   */
  private async financeRecordsOf(reference: string): Promise<FinanceRecords> {
    const record =
      (await this.statuses.find(reference)) ??
      ProformaStatus.untouched(reference);
    const settlements = await this.settlements.activeOn([
      { document: 'proforma', reference },
    ]);
    const decisions = await this.returnDecisions.inForce();
    const named = await this.decisionsNamed(record, decisions);
    const inForce = await this.links.inForce();
    const pointing = inForce.filter(
      ({ link }) => link.targetReference === reference,
    );
    const namesAnother =
      pointing.length > 0 ||
      record.moves().some((move) => move.linkedReference !== undefined);
    return {
      record,
      settlements,
      decisions,
      named,
      pointing,
      records: namesAnother ? await this.records.currentStatuses() : null,
    };
  }

  /** (Area 7b) what names the pro-formas its links and its history name — the sales data's read only when there is one. */
  private async othersNamed(
    records: FinanceRecords['records'],
    start: FinanceStartDate,
  ): Promise<OtherProformas> {
    if (records === null) return { proformas: [], records: [] };
    const answered = await this.salesDocuments.proformasSince(start);
    return {
      proformas: answered.filter(({ date }) => start.includes(date)),
      records,
    };
  }

  /** (Area 7) the decisions on its returns, and any its history names that was undone since — one more read, only then. */
  private async decisionsNamed(
    record: ProformaStatus,
    inForce: readonly ReturnDecisionView[],
  ): Promise<ReturnDecisionView[]> {
    const own = inForce.filter(
      (decision) => decision.proformaReference === record.reference(),
    );
    const undone = record
      .moves()
      .flatMap(({ returnDecisionId }) =>
        typeof returnDecisionId !== 'string' ||
        own.some((decision) => decision.id === returnDecisionId)
          ? []
          : [returnDecisionId],
      );
    return undone.length === 0
      ? own
      : [...own, ...(await this.returnDecisions.byIds([...new Set(undone)]))];
  }

  /** The receipts the allocations name, as the sales data holds them now — no read when there is none. */
  private async receiptsSettling(
    settled: SettledObligations,
  ): Promise<Receipt[]> {
    const references = settled.receiptReferences();
    if (references.length === 0) return [];
    return this.salesDocuments.receiptsByReferences(references);
  }
}

/** Area 4's `customer-mismatch`: settlements from an account other than the pro-forma's customer's now. */
function customerFlags(
  proforma: ProformaSummary,
  settled: SettledObligations,
): ProformaFlag[] {
  return settled.fromAccountOtherThan(proforma.customer?.detailCode ?? null)
    ? ['customer-mismatch']
    : [];
}

/** The linked invoices by date then number, then the unlinked ones an active conversion keeps. */
function invoicesOf(
  record: ProformaStatus,
  proforma: ProformaSummary,
  linked: readonly LinkedInvoice[],
  returns: readonly ReturnPartReading[],
): ProformaInvoice[] {
  const returnsOf = (reference: string) =>
    returns.filter((each) => each.invoice?.reference === reference);
  const approved = record.status() === 'approved';
  const shown = linked
    .toSorted(
      (left, right) =>
        (left.date.isBefore(right.date) ? -1 : 0) ||
        (left.date.isAfter(right.date) ? 1 : 0) ||
        left.number.localeCompare(right.number, 'en', { numeric: true }),
    )
    .map((invoice): ProformaInvoice => {
      const converted = record.isConverted(invoice.reference);
      return {
        reference: invoice.reference,
        number: invoice.number,
        date: invoice.date,
        amountForProforma: invoice.amountForProforma,
        totalAmount: invoice.totalAmount,
        linked: true,
        status: converted ? 'converted' : 'not-converted',
        canConvert: record.mayConvert(invoice, proforma),
        canUndo: converted && approved,
        returns: returnsOf(invoice.reference),
      };
    });
  const unlinked = record
    .activeConversions()
    .filter(
      (conversion) =>
        !linked.some(
          (invoice) => invoice.reference === conversion.invoiceReference,
        ),
    )
    .map(
      (conversion): ProformaInvoice => ({
        reference: conversion.invoiceReference,
        number: null,
        date: null,
        amountForProforma: null,
        totalAmount: null,
        linked: false,
        status: 'converted',
        canConvert: false,
        canUndo: approved,
        returns: returnsOf(conversion.invoiceReference),
      }),
    );
  return [...shown, ...unlinked];
}
