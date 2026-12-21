import { CustomerAccountNotFound } from '@finance/application/exceptions';
import { exclusivelyForCustomers } from '@finance/application/service/customer-lock';
import {
  AccountDescriber,
  AccountWriteContext,
  CustomerAccount,
  SettlementConcern,
} from '@finance/domain/customer-account.aggregate';
import { ObligationSnapshot } from '@finance/domain/events/account-snapshots';
import { CustomerAccountChanged } from '@finance/domain/exceptions/customer-account-changed.exception';
import { ProformaStatus } from '@finance/domain/proforma-status.aggregate';
import { CustomerAccountRepository } from '@finance/domain/service/customer-account.repository';
import { FinanceStartDates } from '@finance/domain/service/finance-start-dates.port';
import { ObligationSettlements } from '@finance/domain/service/obligation-settlements.port';
import { ProformaStatusRepository } from '@finance/domain/service/proforma-status.repository';
import { SalesDocuments } from '@finance/domain/service/sales-documents.port';
import { SettledObligationRef } from '@finance/domain/value/account-amounts';
import { FinanceStartDate } from '@finance/domain/value/finance-start-date.vo';
import { obligationTitle } from '@finance/domain/value/obligation';
import { ProformaSummary } from '@finance/domain/value/proforma-summary';
import { Receipt, receiptLabel } from '@finance/domain/value/receipt';
import {
  ActiveSettlement,
  SettledObligations,
} from '@finance/domain/value/settled-obligations';
import {
  SettlementRow,
  SettlementTarget,
} from '@finance/domain/value/settlement-target';
import { UnitOfWork } from '@framework/application';
import { Clock, DisplayNameProvider, Identity } from '@framework/domain';

/** What a write on a customer's account reads. */
export interface AccountWriteSources {
  readonly salesDocuments: SalesDocuments;
  readonly startDates: FinanceStartDates;
  readonly accounts: CustomerAccountRepository;
  readonly statuses: ProformaStatusRepository;
  readonly settlements: ObligationSettlements;
  readonly displayNames: DisplayNameProvider;
  readonly clock: Clock;
  readonly unitOfWork: UnitOfWork;
}

/** One row of an allocation or a credit spend as the user sent it. */
export interface SettlementRowRequest {
  readonly proformaReference: string;
  readonly obligationId: string;
  /** In Rial, as typed: 0 or less is the account's refusal, not a validation error. */
  readonly amount: bigint;
}

/**
 * What a write on an account will name, known before the lock so every read
 * of the sales data is made before it (design §5.8): the pro-formas its rows
 * name, and — for an undo or a bring-back — the receipts and obligations its
 * event describes, from the account as it stands (`concerns`, asked of the
 * account read before the lock and again under it).
 */
export interface AccountWritePlan {
  readonly proformaReferences: readonly string[];
  readonly concerns?: (account: CustomerAccount) => SettlementConcern | null;
}

/** What a write on an account works with, inside the customers' lock. */
export interface AccountWriteScope {
  readonly account: CustomerAccount;
  readonly context: AccountWriteContext;
  /** The customer's receipt with this reference in the sales data now (from the start date on); `null` when none. */
  readonly receipt: (reference: string) => Receipt | null;
  /** What each row names: its pro-forma read before the lock, its record and every account's settlements under it (design §5.8). */
  readonly targets: (
    rows: readonly SettlementRowRequest[],
  ) => Promise<SettlementRow[]>;
  /** Names what the plan's `concerns` gives, as the sales data had it before the lock. */
  readonly describer: AccountDescriber;
}

/**
 * Runs a write on the account of `detailCode` (area 4, design §5.3, §5.8).
 * First, without any lock, every read of the sales data: the customer's
 * receipts and name, the pro-formas the plan names with their invoices, and
 * what its `concerns` names. Then, holding the lock of the customer and of
 * each of those pro-formas' customers (sorted), only the database: the
 * account — or, while nobody has acted on it, an opened one when the sales
 * data knows the customer, else `CustomerAccountNotFound` —, the records
 * and settlements the rows name; the actor's name; the clock's now. Then
 * `work`, then the save, which refuses a lost race as
 * `CustomerAccountChanged`. Should the account under the lock concern
 * something the reads before it did not describe, it moved meanwhile:
 * `CustomerAccountChanged` too.
 */
export async function writeOnAccount(
  sources: AccountWriteSources,
  detailCode: string,
  actorId: Identity,
  plan: AccountWritePlan,
  work: (scope: AccountWriteScope) => void | Promise<void>,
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
    plan.proformaReferences,
    start,
  );
  const invoiceNumbers = await invoiceNumbersOf(
    sources,
    [...proformas.values()].flatMap((proforma) =>
      proforma === null ? [] : [proforma.reference],
    ),
    start,
  );
  const name = await customerName(
    sources,
    detailCode,
    receipts,
    [...proformas.values()],
    start,
  );
  const facts = new AccountFactsReader(
    sources,
    start,
    receipts,
    invoiceNumbers,
  );
  const described = await facts.describe(
    plan.concerns === undefined
      ? null
      : plan.concerns(
          (await sources.accounts.find(detailCode)) ??
            CustomerAccount.opened(detailCode),
        ),
  );
  const customers = [...proformas.values()].map(
    (proforma) => proforma?.customer?.detailCode ?? null,
  );
  await exclusivelyForCustomers(
    sources.unitOfWork,
    [detailCode, ...customers],
    async () => {
      const stored = await sources.accounts.find(detailCode);
      if (stored === null && name === undefined) {
        throw new CustomerAccountNotFound(detailCode);
      }
      const account = stored ?? CustomerAccount.opened(detailCode);
      if (plan.concerns !== undefined) {
        const concern = plan.concerns(account);
        if (concern !== null && !described.covers(concern)) {
          throw new CustomerAccountChanged(detailCode);
        }
      }
      await work({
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
        targets: (rows) => facts.targets(rows, proformas),
        describer: described.describer,
      });
      await sources.accounts.save(account);
    },
  );
}

/** The pro-formas the rows name, each in the sales data now (series 20, from the start date on) or `null`. */
async function proformasNamed(
  sources: AccountWriteSources,
  references: readonly string[],
  start: FinanceStartDate,
): Promise<Map<string, ProformaSummary | null>> {
  const found = new Map<string, ProformaSummary | null>();
  for (const reference of new Set(references)) {
    const proforma = await sources.salesDocuments.proformaByReference(
      reference,
      start,
    );
    found.set(
      reference,
      proforma !== null && start.includes(proforma.date) ? proforma : null,
    );
  }
  return found;
}

/**
 * The customer's name as the sales data gives it now — from its receipts,
 * else the pro-formas read, else its pro-formas from the start date on (one
 * more read, only then); `undefined` when the sales data does not know the
 * customer (an account with a record is still written, nameless).
 */
async function customerName(
  sources: AccountWriteSources,
  detailCode: string,
  receipts: readonly Receipt[],
  proformas: readonly (ProformaSummary | null)[],
  start: FinanceStartDate,
): Promise<string | null | undefined> {
  if (receipts.length > 0) return receipts[0].customer.name;
  const named = proformas.find(
    (proforma) => proforma?.customer?.detailCode === detailCode,
  );
  if (named?.customer) return named.customer.name;
  const since = await sources.salesDocuments.proformasSince(start);
  const own = since.find(
    (proforma) =>
      start.includes(proforma.date) &&
      proforma.customer?.detailCode === detailCode,
  );
  return own?.customer ? own.customer.name : undefined;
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
}

/** What an account's write reads of pro-formas' records and the sales data. */
class AccountFactsReader {
  constructor(
    private readonly sources: AccountWriteSources,
    private readonly start: FinanceStartDate,
    private readonly receipts: readonly Receipt[],
    /** Read before the lock, for the rows' pro-formas. */
    private readonly invoiceNumbers: ReadonlyMap<
      string,
      ReadonlyMap<string, string>
    >,
  ) {}

  /**
   * Each row's target (design R3, §5.6), under the lock: its pro-forma (read
   * before it), its record's obligation and every active settlement of that
   * pro-forma from any account — one read of the settlements in all.
   */
  async targets(
    rows: readonly SettlementRowRequest[],
    proformas: ReadonlyMap<string, ProformaSummary | null>,
  ): Promise<SettlementRow[]> {
    const found = [...proformas.values()].filter(
      (proforma): proforma is ProformaSummary => proforma !== null,
    );
    const records = new Map<string, ProformaStatus | null>();
    for (const proforma of found) {
      records.set(
        proforma.reference,
        await this.sources.statuses.find(proforma.reference),
      );
    }
    const settled = await this.sources.settlements.activeOn(
      found.map((proforma) => proforma.reference),
    );
    return rows.map((row) => {
      const proforma = proformas.get(row.proformaReference) ?? null;
      return {
        amount: row.amount,
        target: this.targetOf(
          row,
          proforma,
          proforma === null ? null : (records.get(proforma.reference) ?? null),
          settled,
        ),
      };
    });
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
    return {
      covers: (other) =>
        other.receipts.every((reference) => receipts.has(reference)) &&
        other.obligations.every((ref) => obligations.has(keyOf(ref))),
      describer: {
        receipt: (reference) => {
          const receipt =
            known.find((each) => each.reference === reference) ?? null;
          return {
            reference,
            label: receiptLabel(receipt, reference),
            description: receipt?.description ?? null,
          };
        },
        obligation: (ref) =>
          obligations.get(keyOf(ref)) ?? {
            proformaReference: ref.proformaReference,
            proformaNumber: null,
            title: ref.obligationId,
          },
      },
    };
  }

  private targetOf(
    row: SettlementRowRequest,
    proforma: ProformaSummary | null,
    record: ProformaStatus | null,
    settled: readonly ActiveSettlement[],
  ): SettlementTarget {
    if (proforma === null) {
      return {
        found: 'no-proforma',
        proformaReference: row.proformaReference,
        obligationId: row.obligationId,
      };
    }
    const obligation = record
      ?.obligations()
      .find((each) => each.id.asString() === row.obligationId);
    if (record === null || obligation === undefined) {
      return {
        found: 'no-obligation',
        proformaReference: proforma.reference,
        obligationId: row.obligationId,
      };
    }
    const invoice = record.invoiceOf(obligation);
    const numbers = this.invoiceNumbers.get(proforma.reference);
    return {
      found: 'obligation',
      obligation: {
        proformaReference: proforma.reference,
        proformaNumber: proforma.number,
        obligationId: row.obligationId,
        title: obligationTitle(
          obligation.termTitle,
          invoice === null ? null : (numbers?.get(invoice) ?? null),
        ),
        kind: obligation.kind,
        active: obligation.isActive(),
        amount: obligation.amount,
        customerDetailCode: proforma.customer?.detailCode ?? null,
        settled: SettledObligations.underCustomerLock(
          settled.filter(
            (settlement) => settlement.proformaReference === proforma.reference,
          ),
        ),
      },
    };
  }

  /** An obligation as the sales data and its record name it now; its pro-forma's number `null` when the sales data no longer holds it. */
  private async obligationSnapshot(
    ref: SettledObligationRef,
  ): Promise<ObligationSnapshot> {
    const proforma = await this.sources.salesDocuments.proformaByReference(
      ref.proformaReference,
      this.start,
    );
    const record = await this.sources.statuses.find(ref.proformaReference);
    const obligation = record
      ?.obligations()
      .find((each) => each.id.asString() === ref.obligationId);
    const invoice = record && obligation ? record.invoiceOf(obligation) : null;
    let invoiceNumber: string | null = null;
    if (invoice !== null) {
      const invoices = await this.sources.salesDocuments.invoicesOfProforma(
        ref.proformaReference,
        this.start,
      );
      invoiceNumber =
        invoices.find((each) => each.reference === invoice)?.number ?? null;
    }
    return {
      proformaReference: ref.proformaReference,
      proformaNumber:
        proforma !== null && this.start.includes(proforma.date)
          ? proforma.number
          : null,
      title:
        obligation === undefined
          ? ref.obligationId
          : obligationTitle(obligation.termTitle, invoiceNumber),
    };
  }
}

function keyOf(ref: SettledObligationRef): string {
  return `${ref.proformaReference}\u0000${ref.obligationId}`;
}
