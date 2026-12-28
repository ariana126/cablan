import { CustomerAccountNotFound } from '@finance/application/exceptions';
import {
  customerLockKeys,
  exclusively,
  invoiceLockKey,
} from '@finance/application/service/customer-lock';
import { unlinkedInvoiceOf } from '@finance/application/service/customer-of-unlinked-invoice';
import { InvoiceAgreementReader } from '@finance/application/service/invoice-agreement.reader';
import {
  AccountDescriber,
  AccountWriteContext,
  CustomerAccount,
  SettlementConcern,
} from '@finance/domain/customer-account.aggregate';
import { ObligationSnapshot } from '@finance/domain/events/account-snapshots';
import { CustomerAccountChanged } from '@finance/domain/exceptions/customer-account-changed.exception';
import { CustomerAccountRepository } from '@finance/domain/service/customer-account.repository';
import { FinanceStartDates } from '@finance/domain/service/finance-start-dates.port';
import { InvoiceAgreementRepository } from '@finance/domain/service/invoice-agreement.repository';
import { ObligationSettlements } from '@finance/domain/service/obligation-settlements.port';
import { ProformaStatusRepository } from '@finance/domain/service/proforma-status.repository';
import { SalesDocuments } from '@finance/domain/service/sales-documents.port';
import {
  ObligationSource,
  referencesOf,
  sameSource,
  SettledObligationRef,
} from '@finance/domain/value/account-amounts';
import { ChequeBounce } from '@finance/domain/value/cheque-standing';
import { FinanceStartDate } from '@finance/domain/value/finance-start-date.vo';
import {
  invoiceObligationTitle,
  obligationTitle,
} from '@finance/domain/value/obligation';
import { OPENING_OBLIGATION_TITLE } from '@finance/domain/value/opening-obligation';
import { ProformaSummary } from '@finance/domain/value/proforma-summary';
import { bounceOf, Receipt, receiptLabel } from '@finance/domain/value/receipt';
import {
  ActiveSettlement,
  SettledObligations,
} from '@finance/domain/value/settled-obligations';
import {
  SettleableObligation,
  SettlementRow,
  SettlementTarget,
} from '@finance/domain/value/settlement-target';
import { UnlinkedInvoice } from '@finance/domain/value/unlinked-invoice';
import { UnitOfWork } from '@framework/application';
import { Clock, DisplayNameProvider, Identity } from '@framework/domain';

/** What a write on a customer's account reads. */
export interface AccountWriteSources {
  readonly salesDocuments: SalesDocuments;
  readonly startDates: FinanceStartDates;
  readonly accounts: CustomerAccountRepository;
  readonly statuses: ProformaStatusRepository;
  readonly agreements: InvoiceAgreementRepository;
  /** Which invoices have terms: their customers are known by them alone (area 3b). */
  readonly agreementRows: InvoiceAgreementReader;
  readonly settlements: ObligationSettlements;
  readonly displayNames: DisplayNameProvider;
  readonly clock: Clock;
  readonly unitOfWork: UnitOfWork;
}

/** One row of an allocation or a credit spend as the user sent it. */
export interface SettlementRowRequest {
  readonly source: ObligationSource;
  readonly obligationId: string;
  /** In Rial, as typed: 0 or less is the account's refusal, not a validation error. */
  readonly amount: bigint;
}

/**
 * What a write on an account will name, known before the lock so every read
 * of the sales data is made before it (design §5.8): the documents its rows
 * name, and — for an undo — the receipts and obligations its
 * event describes, from the account as it stands (`concerns`, asked of the
 * account read before the lock and again under it).
 */
export interface AccountWritePlan {
  readonly sources: readonly ObligationSource[];
  readonly concerns?: (account: CustomerAccount) => SettlementConcern | null;
  /** (Area 7) the returned invoice, whose lock the write takes too, whichever document it owes through. */
  readonly returnedInvoice?: string | null;
  /** (Area 7) the customer's name, when what the caller read of the sales data gives it. */
  readonly knownAs?: string;
}

/** What a write does once the account is stored, in the same transaction (area 7: the pro-forma's entry names a decision the account must hold first). */
export type AccountFollowUp = () => Promise<void>;

/** A document the plan names, as the sales data had it before the lock. */
export interface PlannedDocument {
  readonly number: string;
  /** `null` when its customer matches no detail account. */
  readonly customerDetailCode: string | null;
}

/** What a write on an account works with, inside the locks. */
export interface AccountWriteScope {
  readonly account: CustomerAccount;
  readonly context: AccountWriteContext;
  /** The customer's receipt with this reference in the sales data now (from the start date on); `null` when none. */
  readonly receipt: (reference: string) => Receipt | null;
  /** What each row names: its document read before the lock, its record and every account's settlements under it (design §5.8). */
  readonly targets: (
    rows: readonly SettlementRowRequest[],
  ) => Promise<SettlementRow[]>;
  /** Names what the plan's `concerns` gives, as the sales data had it before the lock. */
  readonly describer: AccountDescriber;
  /** One of the plan's documents; `null` when the sales data does not hold it. */
  readonly documentOf: (source: ObligationSource) => PlannedDocument | null;
  /** The bounce in force of a receipt of the customer, or one the plan's `concerns` names. */
  readonly bounceOf: (receiptReference: string) => ChequeBounce | null;
}

/**
 * Runs a write on the account of `detailCode` (area 4, design §5.3, §5.8).
 * First, without any lock, every read of the sales data: the customer's
 * receipts and name (with no account record and nothing else naming it, from
 * a return, then an invoice without terms), the pro-formas the plan names with their invoices, the
 * invoices it names, and what its `concerns` names. Then, holding the lock
 * of the customer, of each of those documents' customers and (area 3b) of
 * each invoice the rows pay — all sorted together —, only the database: the
 * account — or, while nobody has acted on it, an opened one when the sales
 * data knows the customer, else `CustomerAccountNotFound` —, the records
 * and settlements the rows name; the actor's name; the clock's now. Then
 * `work`, then the save, which refuses a lost race as
 * `CustomerAccountChanged`, then the follow-up `work` answered, if any. Should the account under the lock concern
 * something the reads before it did not describe, it moved meanwhile:
 * `CustomerAccountChanged` too.
 */
export async function writeOnAccount(
  sources: AccountWriteSources,
  detailCode: string,
  actorId: Identity,
  plan: AccountWritePlan,
  work: (
    scope: AccountWriteScope,
  ) => void | Promise<void> | Promise<AccountFollowUp | undefined>,
): Promise<void> {
  const start = sources.startDates.current();
  const answered = await sources.salesDocuments.receiptsOfCustomer(
    detailCode,
    start,
  );
  const receipts = answered.filter(
    (receipt) =>
      receipt.customer.detailCode === detailCode &&
      start.includes(receipt.date),
  );
  const proformas = await proformasNamed(
    sources,
    referencesOf('proforma', plan.sources),
    start,
  );
  const invoiceNumbers = await invoiceNumbersOf(
    sources,
    [...proformas.values()].map((proforma) => proforma.reference),
    start,
  );
  const concern =
    plan.concerns?.(
      (await sources.accounts.find(detailCode)) ??
        CustomerAccount.opened(detailCode),
    ) ?? null;
  const paidInvoices = referencesOf('invoice', plan.sources);
  const { name: named, invoices } = await namedByItsDocuments(
    sources,
    detailCode,
    receipts,
    [...proformas.values()],
    [
      ...paidInvoices,
      ...referencesOf(
        'invoice',
        (concern?.obligations ?? []).map((ref) => ref.source),
      ),
    ],
    start,
    plan.knownAs,
  );
  let name = named;
  // An account with a record is written nameless: only one without is looked for further.
  if (
    name === undefined &&
    (await sources.accounts.find(detailCode)) === null
  ) {
    name = await nameElsewhere(sources.salesDocuments, detailCode, start);
  }
  const facts = new AccountFactsReader(
    sources,
    start,
    receipts,
    proformas,
    invoiceNumbers,
    invoices,
  );
  const described = await facts.describe(concern);
  const customers = [
    ...proformas.values(),
    ...paidInvoices.flatMap((reference) => invoices.get(reference) ?? []),
  ].map((document) => document.customer?.detailCode ?? null);
  const lockedInvoices = [
    ...paidInvoices,
    ...(plan.returnedInvoice ? [plan.returnedInvoice] : []),
  ];
  await exclusively(
    sources.unitOfWork,
    [
      ...customerLockKeys([detailCode, ...customers]),
      ...lockedInvoices.map((reference) => invoiceLockKey(reference)),
    ],
    async () => {
      const stored = await sources.accounts.find(detailCode);
      if (stored === null && name === undefined) {
        throw new CustomerAccountNotFound(detailCode);
      }
      const account = stored ?? CustomerAccount.opened(detailCode);
      if (plan.concerns !== undefined) {
        const current = plan.concerns(account);
        if (current !== null && !described.covers(current)) {
          throw new CustomerAccountChanged(detailCode);
        }
      }
      const followUp = await work({
        account,
        context: {
          by: {
            userId: actorId.asString(),
            name: await sources.displayNames.getName(actorId),
          },
          at: sources.clock.now(),
          customerName: name ?? null,
        },
        receipt: (reference) =>
          receipts.find((receipt) => receipt.reference === reference) ?? null,
        targets: (rows) => facts.targets(rows, account),
        describer: described.describer,
        documentOf: (source) => {
          const held = plannedDocument(source, proformas, invoices);
          return held === undefined
            ? null
            : {
                number: held.number,
                customerDetailCode: held.customer?.detailCode ?? null,
              };
        },
        bounceOf: described.bounceOf,
      });
      await sources.accounts.save(account);
      await followUp?.();
    },
  );
}

/** The document `source` names among those read before the lock; none stands behind an opening obligation. */
function plannedDocument(
  { document, reference }: ObligationSource,
  proformas: ReadonlyMap<string, ProformaSummary>,
  invoices: ReadonlyMap<string, UnlinkedInvoice>,
): ProformaSummary | UnlinkedInvoice | undefined {
  switch (document) {
    case 'proforma': {
      return proformas.get(reference);
    }
    case 'invoice': {
      return invoices.get(reference);
    }
    case 'opening': {
      return undefined;
    }
  }
}

/** What the last resorts call a customer nothing else names (one more read each, only then): its sales returns (area 7), else an invoice with no terms. */
async function nameElsewhere(
  salesDocuments: SalesDocuments,
  detailCode: string,
  start: FinanceStartDate,
): Promise<string | undefined> {
  const returns = await salesDocuments.returnsOfCustomer(detailCode, start);
  const own = returns.find(
    (part) =>
      part.customer?.detailCode === detailCode && start.includes(part.date),
  );
  if (own?.customer) return own.customer.name;
  const unlinked = await unlinkedInvoiceOf(salesDocuments, detailCode, start);
  return unlinked?.customer?.name;
}

/** The pro-formas the rows name that the sales data holds now (series 20, from the start date on), by the reference asked. */
async function proformasNamed(
  sources: AccountWriteSources,
  references: readonly string[],
  start: FinanceStartDate,
): Promise<Map<string, ProformaSummary>> {
  const found = new Map<string, ProformaSummary>();
  for (const reference of references) {
    const proforma = await sources.salesDocuments.proformaByReference(
      reference,
      start,
    );
    if (proforma !== null && start.includes(proforma.date)) {
      found.set(reference, proforma);
    }
  }
  return found;
}

/**
 * The customer's name as the sales data gives it now — `knownAs` when the
 * caller read it already, else from its receipts,
 * else the pro-formas read, else its pro-formas from the start date on (one
 * more read, only then), else (area 3b) the invoices with terms; `undefined`
 * when the sales data does not know the customer (an account with a record
 * is still written, nameless). With it, the invoices `asked` for that it
 * holds from the start date on: they and the invoices with terms are one
 * read, none when there is nothing to ask.
 */
async function namedByItsDocuments(
  sources: AccountWriteSources,
  detailCode: string,
  receipts: readonly Receipt[],
  proformas: readonly ProformaSummary[],
  asked: readonly string[],
  start: FinanceStartDate,
  knownAs?: string,
): Promise<{
  name: string | undefined;
  invoices: Map<string, UnlinkedInvoice>;
}> {
  const known =
    knownAs ??
    receipts.at(0)?.customer.name ??
    nameIn(proformas, detailCode) ??
    nameIn(
      await sources.salesDocuments.proformasSince(start),
      detailCode,
      start,
    );
  const rows =
    known === undefined ? await sources.agreementRows.withTerms() : [];
  const withTerms = rows.map((row) => row.reference);
  const references = [...new Set([...asked, ...withTerms])];
  const answered =
    references.length === 0
      ? []
      : await sources.salesDocuments.invoicesByReferences(references, start);
  const held = answered.filter((invoice) => start.includes(invoice.date));
  return {
    name:
      known ??
      nameIn(
        held.filter((invoice) => withTerms.includes(invoice.reference)),
        detailCode,
      ),
    invoices: new Map(held.map((invoice) => [invoice.reference, invoice])),
  };
}

/** What the first of `documents` that is the customer's calls it. */
function nameIn(
  documents: readonly (ProformaSummary | UnlinkedInvoice)[],
  detailCode: string,
  start?: FinanceStartDate,
): string | undefined {
  return documents.find(
    (document) =>
      document.customer?.detailCode === detailCode &&
      (start === undefined || start.includes(document.date)),
  )?.customer?.name;
}

/** The invoice numbers Nosa links to each pro-forma now, by invoice reference. */
async function invoiceNumbersOf(
  sources: AccountWriteSources,
  proformaReferences: readonly string[],
  start: FinanceStartDate,
): Promise<Map<string, ReadonlyMap<string, string>>> {
  const numbers = new Map<string, ReadonlyMap<string, string>>();
  for (const reference of new Set(proformaReferences)) {
    const invoices = await sources.salesDocuments.invoicesOfProforma(
      reference,
      start,
    );
    numbers.set(
      reference,
      new Map(invoices.map((invoice) => [invoice.reference, invoice.number])),
    );
  }
  return numbers;
}

/** What the reads before the lock describe, and whether a concern is within them. */
interface Described {
  readonly describer: AccountDescriber;
  readonly covers: (concern: SettlementConcern) => boolean;
  readonly bounceOf: (receiptReference: string) => ChequeBounce | null;
}

/** A document's obligation as its record and the sales data name it: everything of its target but what is settled of it. */
type FoundObligation = Omit<SettleableObligation, 'settled'>;

/** A document's obligation a row names, or why there is none. */
type ObligationLookup = FoundObligation | 'no-document' | 'no-obligation';

/** What an account's write reads of documents' records, with what the sales data answered before the lock. */
class AccountFactsReader {
  constructor(
    private readonly sources: AccountWriteSources,
    private readonly start: FinanceStartDate,
    private readonly receipts: readonly Receipt[],
    /** The rows' pro-formas, by the reference asked. */
    private readonly proformas: ReadonlyMap<string, ProformaSummary>,
    private readonly invoiceNumbers: ReadonlyMap<
      string,
      ReadonlyMap<string, string>
    >,
    /** The rows' and the concern's invoices. */
    private readonly invoices: ReadonlyMap<string, UnlinkedInvoice>,
  ) {}

  /**
   * Each row's target (design R3, §5.6), under the lock: its document (read
   * before it), its record's obligation and every active settlement of that
   * document from any account — one read of the settlements in all. An
   * opening obligation is `account`'s own, which holds all of this.
   */
  async targets(
    rows: readonly SettlementRowRequest[],
    account: CustomerAccount,
  ): Promise<SettlementRow[]> {
    const targets: SettlementTarget[] = [];
    const settled = await this.sources.settlements.activeOn([
      ...[...this.proformas.values()].map(({ reference }) => ({
        document: 'proforma' as const,
        reference,
      })),
      ...[...this.invoices.keys()].map((reference) => ({
        document: 'invoice' as const,
        reference,
      })),
    ]);
    for (const row of rows) {
      targets.push(await this.targetOf(row, account, settled));
    }
    return rows.map(({ amount }, index) => ({
      amount,
      target: targets[index],
    }));
  }

  private async targetOf(
    { source, obligationId }: SettlementRowRequest,
    account: CustomerAccount,
    settled: readonly ActiveSettlement[],
  ): Promise<SettlementTarget> {
    switch (source.document) {
      case 'opening': {
        const obligation = account.openingTarget(obligationId);
        return obligation === null
          ? { found: 'no-obligation', source, obligationId }
          : { found: 'obligation', obligation };
      }
      case 'invoice': {
        return targetAmong(
          await this.invoiceTarget(source.reference, obligationId),
          { source, obligationId },
          settled,
        );
      }
      case 'proforma': {
        return targetAmong(
          await this.proformaTarget(source.reference, obligationId),
          { source, obligationId },
          settled,
        );
      }
    }
  }

  /** Reads, before the lock, what names `concern`'s receipts and obligations. */
  async describe(concern: SettlementConcern | null): Promise<Described> {
    const asked = concern ?? { receipts: [], obligations: [] };
    const missing = asked.receipts.filter(
      (reference) =>
        !this.receipts.some((receipt) => receipt.reference === reference),
    );
    const known = [
      ...this.receipts,
      ...(missing.length === 0
        ? []
        : await this.sources.salesDocuments.receiptsByReferences(missing)),
    ];
    const obligations = new Map<string, ObligationSnapshot>();
    for (const ref of asked.obligations) {
      obligations.set(keyOf(ref), await this.obligationSnapshot(ref));
    }
    const receipts = new Set(asked.receipts);
    const receiptOf = (reference: string) =>
      known.find((each) => each.reference === reference) ?? null;
    return {
      bounceOf: (reference) => bounceOf(receiptOf(reference)),
      covers: (other) =>
        other.receipts.every((reference) => receipts.has(reference)) &&
        other.obligations.every((ref) => obligations.has(keyOf(ref))),
      describer: {
        receipt: (reference) => {
          const receipt = receiptOf(reference);
          return {
            reference,
            label: receiptLabel(receipt, reference),
            description: receipt?.description ?? null,
          };
        },
        obligation: (ref) =>
          obligations.get(keyOf(ref)) ?? {
            source: ref.source,
            documentNumber: null,
            title: ref.obligationId,
          },
      },
    };
  }

  private async proformaTarget(
    asked: string,
    obligationId: string,
  ): Promise<ObligationLookup> {
    const proforma = this.proformas.get(asked);
    if (proforma === undefined) return 'no-document';
    const record = await this.sources.statuses.find(proforma.reference);
    const obligation = record
      ?.obligations()
      .find((each) => each.id.asString() === obligationId);
    if (!record || obligation === undefined) return 'no-obligation';
    const invoice = record.invoiceOf(obligation);
    const numbers = this.invoiceNumbers.get(proforma.reference);
    return {
      source: { document: 'proforma', reference: proforma.reference },
      documentNumber: proforma.number,
      obligationId,
      title: obligationTitle(
        obligation.termTitle,
        invoice === null ? null : (numbers?.get(invoice) ?? null),
      ),
      kind: obligation.kind,
      active: obligation.isActive(),
      amount: obligation.amount,
      customerDetailCode: proforma.customer?.detailCode ?? null,
    };
  }

  /** (Area 3b) an invoice is payable while the sales data holds it, wholly linked since its terms or not. */
  private async invoiceTarget(
    reference: string,
    obligationId: string,
  ): Promise<ObligationLookup> {
    const invoice = this.invoices.get(reference);
    if (invoice === undefined) return 'no-document';
    const agreement = await this.sources.agreements.find(reference);
    const obligation = agreement
      ?.obligations()
      .find((each) => each.id.asString() === obligationId);
    if (obligation === undefined) return 'no-obligation';
    return {
      source: { document: 'invoice', reference },
      documentNumber: invoice.number,
      obligationId,
      title: invoiceObligationTitle(obligation.termTitle, invoice),
      kind: obligation.kind,
      active: obligation.isActive(),
      amount: obligation.amount,
      customerDetailCode: invoice.customer?.detailCode ?? null,
    };
  }

  /** An obligation as the sales data and its record name it now; its document's number `null` when the sales data no longer holds it. */
  private obligationSnapshot(
    ref: SettledObligationRef,
  ): Promise<ObligationSnapshot> {
    switch (ref.source.document) {
      case 'proforma': {
        return this.proformaSnapshot(ref);
      }
      case 'invoice': {
        return this.invoiceSnapshot(ref);
      }
      case 'opening': {
        return Promise.resolve({
          source: ref.source,
          documentNumber: null,
          title: OPENING_OBLIGATION_TITLE,
        });
      }
    }
  }

  private async proformaSnapshot(
    ref: SettledObligationRef,
  ): Promise<ObligationSnapshot> {
    const { reference } = ref.source;
    const proforma = await this.sources.salesDocuments.proformaByReference(
      reference,
      this.start,
    );
    const record = await this.sources.statuses.find(reference);
    const obligation = record
      ?.obligations()
      .find((each) => each.id.asString() === ref.obligationId);
    const invoice = record && obligation ? record.invoiceOf(obligation) : null;
    let invoiceNumber: string | null = null;
    if (invoice !== null) {
      const invoices = await this.sources.salesDocuments.invoicesOfProforma(
        reference,
        this.start,
      );
      invoiceNumber =
        invoices.find((each) => each.reference === invoice)?.number ?? null;
    }
    return {
      source: ref.source,
      documentNumber:
        proforma !== null && this.start.includes(proforma.date)
          ? proforma.number
          : null,
      title:
        obligation === undefined
          ? ref.obligationId
          : obligationTitle(obligation.termTitle, invoiceNumber),
    };
  }

  private async invoiceSnapshot(
    ref: SettledObligationRef,
  ): Promise<ObligationSnapshot> {
    const { reference } = ref.source;
    const number = this.invoices.get(reference)?.number ?? null;
    const agreement = await this.sources.agreements.find(reference);
    const obligation = agreement
      ?.obligations()
      .find((each) => each.id.asString() === ref.obligationId);
    return {
      source: ref.source,
      documentNumber: number,
      title:
        obligation === undefined
          ? ref.obligationId
          : invoiceObligationTitle(obligation.termTitle, { reference, number }),
    };
  }
}

/** A document's obligation with what is settled of it under the lock, or why there is none. */
function targetAmong(
  found: ObligationLookup,
  asked: SettledObligationRef,
  settled: readonly ActiveSettlement[],
): SettlementTarget {
  if (typeof found === 'string') return { found, ...asked };
  return {
    found: 'obligation',
    obligation: {
      ...found,
      settled: SettledObligations.underLock(
        settled.filter((settlement) =>
          sameSource(settlement.source, found.source),
        ),
      ),
    },
  };
}

function keyOf(ref: SettledObligationRef): string {
  return [ref.source.document, ref.source.reference, ref.obligationId].join(
    '\u0000',
  );
}
