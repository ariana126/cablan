import { MoveProformaCommand } from '@finance/application/commands/move-proforma/move-proforma.command';
import { MoveProformaHandler } from '@finance/application/commands/move-proforma/move-proforma.handler';
import { FinanceStartDate } from '@finance/domain/value/finance-start-date.vo';
import { ImmediateUnitOfWork } from '@framework/application/support/immediate-unit-of-work';

import { ACCOUNT_NOW, KARIMI } from './account-write-sources';
import { NEXT_PROFORMA, THIRD_PROFORMA } from './agreement-change-fixtures';
import { CONVERSION_PROFORMA } from './conversion-fixtures';
import { FixedClock } from './fixed-clock';
import { FixedFinanceStartDates } from './fixed-finance-start-dates';
import { InMemoryCustomerAccountRepository } from './in-memory-customer-account-repository';
import { InMemoryProformaStatusRepository } from './in-memory-proforma-status-repository';
import { StubDisplayNameProvider } from './stub-display-name-provider';
import { StubSalesDocuments } from './stub-sales-documents';

/** What the writes of area 7b read, in memory: the customer's three pro-formas, untouched. The sales data refuses a read while the lock is held. */
export function agreementChangeSources() {
  const salesDocuments = new StubSalesDocuments();
  salesDocuments.answers(CONVERSION_PROFORMA, NEXT_PROFORMA, THIRD_PROFORMA);
  const unitOfWork = new ImmediateUnitOfWork();
  salesDocuments.refusesReadsWhile(() => unitOfWork.isOpen());
  return {
    salesDocuments,
    startDates: new FixedFinanceStartDates(
      FinanceStartDate.fromString('2026-10-23'),
    ),
    statuses: new InMemoryProformaStatusRepository(),
    accounts: new InMemoryCustomerAccountRepository(),
    displayNames: new StubDisplayNameProvider().name(KARIMI, 'کریمی'),
    clock: new FixedClock(ACCOUNT_NOW),
    unitOfWork,
  };
}

export type AgreementChangeFakes = ReturnType<typeof agreementChangeSources>;

/** Closes or reopens the old pro-forma, `ref-1`, through the real command, as another user's write would. */
export async function moveOld(
  fakes: AgreementChangeFakes,
  move: 'close' | 'reopen',
  expectedEnding?: MoveProformaCommand['expectedEnding'],
): Promise<void> {
  const handler = new MoveProformaHandler(
    fakes.salesDocuments,
    fakes.startDates,
    fakes.statuses,
    fakes.accounts,
    fakes.accounts,
    fakes.statuses,
    fakes.displayNames,
    fakes.clock,
    fakes.unitOfWork,
  );
  await handler.execute(
    new MoveProformaCommand(
      CONVERSION_PROFORMA.reference,
      move,
      move === 'close' ? 'approved' : 'closed',
      'دلیل',
      null,
      KARIMI,
      expectedEnding,
    ),
  );
}

/** Names, as they happen, the reads of finance's own records made with no unit of work open. */
export function financeReadsOutsideSnapshot({
  statuses,
  accounts,
  unitOfWork,
}: AgreementChangeFakes): string[] {
  const outside: string[] = [];
  const watch = <K extends string>(
    target: Record<K, (...args: never[]) => unknown>,
    methods: readonly K[],
  ) => {
    for (const method of methods) {
      const read = target[method];
      target[method] = (...args) => {
        if (!unitOfWork.isOpen()) outside.push(method);
        return Reflect.apply(read, target, args) as unknown;
      };
    }
  };
  watch(statuses as never, ['find', 'currentStatuses', 'inForce']);
  watch(accounts as never, ['activeOn', 'inForce', 'byIds']);
  return outside;
}
