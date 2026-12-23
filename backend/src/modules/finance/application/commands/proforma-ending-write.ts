import {
  customerLockKeys,
  exclusively,
} from '@finance/application/service/customer-lock';
import { endingFactsOf } from '@finance/application/service/ending-facts';
import { ProformaLinkReader } from '@finance/application/service/proforma-link.reader';
import {
  AccountWriteContext,
  CustomerAccount,
} from '@finance/domain/customer-account.aggregate';
import { ProformaEndingChanged } from '@finance/domain/exceptions/proforma-ending-changed.exception';
import { ProformaStatusChanged } from '@finance/domain/exceptions/proforma-status-changed.exception';
import {
  ProformaStatus,
  ProformaWriteContext,
} from '@finance/domain/proforma-status.aggregate';
import { CustomerAccountRepository } from '@finance/domain/service/customer-account.repository';
import { LinkedInvoice } from '@finance/domain/value/linked-invoice';
import { ProformaEnding } from '@finance/domain/value/proforma-ending';
import { isReplaced } from '@finance/domain/value/proforma-link';
import { ProformaStatusName } from '@finance/domain/value/proforma-status-name';
import { ProformaSummary } from '@finance/domain/value/proforma-summary';
import { Receipt } from '@finance/domain/value/receipt';
import { SettledObligations } from '@finance/domain/value/settled-obligations';
import { Identity } from '@framework/domain';

import {
  findProforma,
  ProformaWriteSources,
  recordForWrite,
} from './proforma-write';

/** What a write ending, or reopening, a pro-forma reads and saves (area 7b): the customer's account too. */
export interface EndingWriteSources extends ProformaWriteSources {
  readonly accounts: CustomerAccountRepository;
  readonly links: ProformaLinkReader;
}

/** What the user was shown an ending would do, in Rial. */
export interface ExpectedEnding {
  readonly toCredit: bigint;
  readonly released: bigint;
}

/** A void or a close as the user asked for it. */
export interface EndingRequest {
  readonly move: 'void' | 'close';
  readonly expectedStatus: ProformaStatusName;
  readonly reason: string | null;
  readonly expected: ExpectedEnding;
  /** The new pro-forma whose replacement ends this one; `null` for a void or close of its own. */
  readonly replacedBy: Pick<ProformaSummary, 'reference' | 'number'> | null;
}

/** What the sales data says an ending depends on, read before the lock. */
export interface EndingSources {
  readonly linked: readonly LinkedInvoice[];
  readonly receipts: readonly Receipt[];
  /** The receipts asked for: one paying it now that is not among them came in since. */
  readonly receiptsAsked: ReadonlySet<string>;
}

/** Voids or closes a pro-forma, holding its customer's lock (none without a detail code). */
export async function writeEnding(
  sources: EndingWriteSources,
  reference: string,
  actorId: Identity,
  request: EndingRequest,
): Promise<void> {
  const proforma = await findProforma(sources, reference);
  const facts = await readEndingFacts(sources, proforma);
  await exclusively(
    sources.unitOfWork,
    customerLockKeys([proforma.customer?.detailCode ?? null]),
    async () => {
      const { record, context } = await recordForWrite(
        sources,
        proforma,
        actorId,
        'locked',
      );
      await endProforma(sources, facts, record, context, request);
    },
  );
}

/** Before the lock (design §5.8): the invoices of `proforma`, and the receipts paying it — no read when none does. */
export async function readEndingFacts(
  sources: ProformaWriteSources,
  proforma: ProformaSummary,
): Promise<EndingSources> {
  const linked = await sources.salesDocuments.invoicesOfProforma(
    proforma.reference,
    sources.startDates.current(),
  );
  const asked = SettledObligations.of(
    await sources.settlements.activeOn([
      { document: 'proforma', reference: proforma.reference },
    ]),
  ).receiptReferences();
  return {
    linked,
    receipts:
      asked.length === 0
        ? []
        : await sources.salesDocuments.receiptsByReferences(asked),
    receiptsAsked: new Set(asked),
  };
}

/**
 * Ends `record` under the customer's lock (area 7b, design §5.1–§5.2), and
 * saves both records, the account first — only when there is something to
 * free or release. The aggregate checks the status, the move, the reason and
 * the ending's blocker; then `ProformaEndingChanged` when the ending is not
 * the one the user was shown, or a receipt paying it was not among those
 * read before the lock, whose bounce is then unknown.
 */
export async function endProforma(
  sources: EndingWriteSources,
  facts: EndingSources,
  record: ProformaStatus,
  context: ProformaWriteContext,
  request: EndingRequest,
): Promise<void> {
  const { proforma, settled } = context;
  const { move, expectedStatus, reason, expected } = request;
  const ending = record.endingBy(
    move,
    endingFactsOf(proforma, facts.linked, settled, facts.receipts),
  );
  const replacedBy =
    request.replacedBy === null
      ? null
      : {
          reference: request.replacedBy.reference,
          number: request.replacedBy.number,
        };
  if (move === 'void') {
    record.voidProforma(expectedStatus, reason, context, ending, replacedBy);
  } else {
    record.close(expectedStatus, reason, context, ending, replacedBy);
  }
  const unread = settled
    .receiptReferences()
    .some((receipt) => !facts.receiptsAsked.has(receipt));
  if (
    unread ||
    ending.toCredit !== expected.toCredit ||
    ending.released !== expected.released
  ) {
    throw new ProformaEndingChanged(proforma.reference);
  }
  await freeOnAccount(sources.accounts, ending, reason, context);
  await sources.statuses.save(record);
}

/**
 * Reopens a pro-forma (area 7b, design §5.3): what closing it released is
 * undone on the account holding it — the customer's then, though the sales
 * data may name another, or none, by now — in the same transaction, both
 * customers locked. A release this could not undo is refused, never left
 * behind: the prepayment would stay unowed with no way back.
 */
export async function writeReopening(
  sources: EndingWriteSources,
  reference: string,
  actorId: Identity,
  request: {
    readonly expectedStatus: ProformaStatusName;
    readonly reason: string | null;
  },
): Promise<void> {
  const { expectedStatus, reason } = request;
  const proforma = await findProforma(sources, reference);
  const customer = proforma.customer?.detailCode ?? null;
  const holding = accountsReleasing(
    SettledObligations.of(
      await sources.settlements.activeOn([
        { document: 'proforma', reference: proforma.reference },
      ]),
    ),
  );
  await exclusively(
    sources.unitOfWork,
    customerLockKeys([customer, ...holding]),
    async () => {
      const { record, context } = await recordForWrite(
        sources,
        proforma,
        actorId,
        'locked',
      );
      record.reopen(
        expectedStatus,
        reason,
        context,
        isReplaced(await sources.links.inForce(), proforma.reference),
      );
      for (const detailCode of accountsReleasing(context.settled)) {
        // Closed again since the read above, on an account not locked.
        if (detailCode !== customer && !holding.includes(detailCode)) {
          throw new ProformaStatusChanged(proforma.reference);
        }
        const account = await sources.accounts.find(detailCode);
        const undone = account?.undoReleases(
          proforma.reference,
          reason ?? '',
          accountContext(context, detailCode),
          proforma.number,
        );
        if (!account || !undone) {
          throw new Error(
            `Pro-forma ${proforma.reference} has a release on account ${detailCode} that a reopening could not undo`,
          );
        }
        await sources.accounts.save(account);
      }
      await sources.statuses.save(record);
    },
  );
}

/** The accounts with an active release of the pro-forma, each once. */
function accountsReleasing(settled: SettledObligations): string[] {
  return [
    ...new Set(
      settled
        .list()
        .filter(({ kind }) => kind === 'release')
        .map(({ accountDetailCode }) => accountDetailCode),
    ),
  ];
}

async function freeOnAccount(
  accounts: CustomerAccountRepository,
  ending: ProformaEnding,
  reason: string | null,
  context: ProformaWriteContext,
): Promise<void> {
  if (ending.rows.length === 0) return;
  const { proforma } = context;
  // Never null here: an ending with rows is blocked without a detail code.
  const detailCode = proforma.customer!.detailCode;
  const account =
    (await accounts.find(detailCode)) ?? CustomerAccount.opened(detailCode);
  account.freeProforma(
    proforma.reference,
    ending,
    reason ?? '',
    accountContext(context, detailCode),
    proforma.number,
  );
  await accounts.save(account);
}

function accountContext(
  { proforma, by, at }: ProformaWriteContext,
  detailCode: string,
): AccountWriteContext {
  return {
    by,
    at,
    customerName:
      proforma.customer?.detailCode === detailCode
        ? proforma.customer.name
        : null,
  };
}
