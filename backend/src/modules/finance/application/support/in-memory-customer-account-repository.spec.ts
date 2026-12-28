import { CustomerAccount } from '@finance/domain/customer-account.aggregate';
import { CalendarDate } from '@finance/domain/value/calendar-date.vo';
import { FinanceStartDate } from '@finance/domain/value/finance-start-date.vo';
import { SettledObligations } from '@finance/domain/value/settled-obligations';

import { InMemoryCustomerAccountRepository } from './in-memory-customer-account-repository';

// The handler specs of area 7 stand on what these answer for a decided
// return: 20,000,000 of invoice 10412, of which 14,000,000 were still owed.
const PROFORMA = { document: 'proforma', reference: 'pf-1' } as const;

function accountWithADecidedReturn(): CustomerAccount {
  const account = CustomerAccount.opened('02/5/647');
  account.decideReturn(
    0,
    {
      partReference: 'ret-7811',
      expectedAmount: 20_000_000n,
      rows: [{ obligationId: 'firm-1', amount: 14_000_000n }],
      forecast: null,
    },
    {
      part: {
        reference: 'ret-7811',
        number: '7811',
        date: CalendarDate.fromString('2027-01-10'),
        customer: { detailCode: '02/5/647', name: 'اصغر' },
        invoice: {
          reference: 'inv-10412',
          number: '10412',
          date: CalendarDate.fromString('2026-12-29'),
        },
        proforma: { reference: 'pf-1', number: '1405090801' },
        amount: 20_000_000n,
      },
      start: FinanceStartDate.fromString('2026-10-23'),
      document: {
        source: PROFORMA,
        documentNumber: '1405090801',
        customerDetailCode: '02/5/647',
        obligations: [
          { obligationId: 'firm-1', title: 'قسط اول', amount: 14_000_000n },
        ],
        settled: SettledObligations.none(),
        bounceOf: () => null,
      },
      proforma: { approved: true, version: 4 },
    },
    {
      by: { userId: 'user-8', name: 'کریمی' },
      at: new Date('2027-01-11T06:30:00.000Z'),
      customerName: 'اصغر',
    },
  );
  return account;
}

describe('InMemoryCustomerAccountRepository with a decided return (area 7)', () => {
  it('answers its reduction as settling the obligation, and not its credit', async () => {
    const sut = new InMemoryCustomerAccountRepository();
    await sut.save(accountWithADecidedReturn());

    const settlements = await sut.activeOn([PROFORMA]);

    expect(
      settlements.map((each) => [each.kind, each.obligationId, each.amount]),
    ).toEqual([['return', 'firm-1', 14_000_000n]]);
  });

  it('answers the decision in force, and its invoice as decided on its pro-forma alone', async () => {
    const sut = new InMemoryCustomerAccountRepository();
    await sut.save(accountWithADecidedReturn());

    const asked = ['inv-10412', 'inv-10413'];
    const decided = [
      await sut.invoicesDecided(PROFORMA.reference, asked),
      await sut.invoicesDecided('another', asked),
      await sut.invoicesDecided(null, asked),
    ];
    const inForce = await sut.inForce();

    expect(decided.map((invoices) => [...invoices])).toEqual([
      ['inv-10412'],
      [],
      [],
    ]);
    expect(
      inForce.map((each) => [each.detailCode, each.partReference, each.credit]),
    ).toEqual([['02/5/647', 'ret-7811', 6_000_000n]]);
  });
});

describe('InMemoryCustomerAccountRepository with opening obligations', () => {
  const context = {
    by: { userId: 'user-1', name: 'یاشار' },
    at: new Date('2026-12-28T06:30:00.000Z'),
    customerName: 'اصغر',
  };

  it('keeps them, and answers what settles them', async () => {
    const sut = new InMemoryCustomerAccountRepository();
    const account = CustomerAccount.opened('02/5/647');
    account.recordOpeningObligations(
      0,
      [{ amount: 5_000_000n, dueDate: CalendarDate.fromString('2027-01-05') }],
      'مانده',
      context,
    );
    const [made] = account.openingObligations();
    account.setOpeningCredit(1, 2_000_000n, 'مانده', context);
    account.spendCredit(
      2,
      [
        {
          target: {
            found: 'obligation',
            obligation: account.openingTarget(made.id)!,
          },
          amount: 2_000_000n,
        },
      ],
      context,
    );

    await sut.save(account);

    const stored = await sut.find('02/5/647');
    expect(stored!.openingObligations()).toEqual([made]);
    const settlements = await sut.activeOn([
      { document: 'opening', reference: '02/5/647' },
    ]);
    expect(settlements.map((each) => [each.obligationId, each.amount])).toEqual(
      [[made.id, 2_000_000n]],
    );
  });
});
