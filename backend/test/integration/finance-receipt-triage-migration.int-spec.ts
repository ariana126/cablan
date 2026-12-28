import { CustomerAccount } from '@finance/domain/customer-account.aggregate';
import { toAccountState } from '@finance/infrastructure/persistence/customer-account.mapper';
import { PrismaService } from '@framework/infrastructure';
import { migrationSql } from '@products/infrastructure/testing/migration-sql';

import { onSchemaBefore, Tx } from './support/scratch-schema';

// The `finance_receipt_triage` migration against real Postgres: what was set
// aside, and what sales had already used, becomes the treasurer's decisions.

const MIGRATION = 'finance_receipt_triage';
const USED_BEFORE = 'پیش از راه‌اندازی دریافت پرداخت در فروش مصرف شده بود';

/** No undo, nor bring-back. */
const NOTHING = 'NULL, NULL, NULL, NULL, NULL';

const at = (day: number) =>
  `2026-12-${String(day).padStart(2, '0')}T06:30:00.000Z`;

const account = (code: string, version: number) => `
  INSERT INTO customer_account (detail_code, opening_credit, version)
    VALUES ('${code}', 0, ${version});`;

/** Set aside by یاشار, and brought back by کریمی two versions later when `broughtBack`. */
const setAside = (
  code: string,
  position: number,
  receipt: string,
  version: number,
  broughtBack = false,
) => {
  const back = broughtBack
    ? `'u-2', 'کریمی', '${at(version + 2)}', 'اشتباه', ${version + 2}`
    : NOTHING;
  return `
  INSERT INTO customer_account_set_aside (id, detail_code, position, receipt_reference, by_user_id, by_name, set_aside_at, reason, version, brought_back_by_user_id, brought_back_by_name, brought_back_at, brought_back_reason, brought_back_version)
    VALUES ('s-${code}-${position}', '${code}', ${position}, '${receipt}', 'u-1', 'یاشار', '${at(version)}', 'تعدیل مس', ${version}, ${back});`;
};

/** What an allocation or a credit spend settles. */
const OBLIGATION = `
  INSERT INTO proforma_status (reference, status, version)
    VALUES ('pf-1', 'approved', 1) ON CONFLICT DO NOTHING;
  INSERT INTO proforma_obligation (id, reference, position, term_position, term_title, kind, amount, due_date, state)
    VALUES ('ob-1', 'pf-1', 0, 0, 'پیش‌پرداخت', 'firm', 9000, '2026-12-01', 'active') ON CONFLICT DO NOTHING;`;

/** Made by فرهادی, and undone in the next version when `undone`. */
const settlement = (
  code: string,
  position: number,
  kind: string,
  receipt: string | null,
  version: number,
  undone = false,
) => {
  const from = receipt === null ? 'NULL' : `'${receipt}'`;
  const pays = kind === 'credit-move' ? 'NULL, NULL' : "'pf-1', 'ob-1'";
  const undo = undone
    ? `'u-3', 'فرهادی', '${at(version + 1)}', 'اشتباه', ${version + 1}`
    : NOTHING;
  return `${OBLIGATION}
  INSERT INTO customer_account_settlement (id, detail_code, position, kind, receipt_reference, proforma_reference, obligation_id, amount, by_user_id, by_name, made_at, version, undone_by_user_id, undone_by_name, undone_at, undo_reason, undone_version)
    VALUES ('t-${code}-${position}', '${code}', ${position}, '${kind}', ${from}, ${pays}, 1000, 'u-3', 'فرهادی', '${at(version)}', ${version}, ${undo});`;
};

const rowsOf = (tx: Tx, table: string) =>
  tx.$queryRawUnsafe<Record<string, unknown>[]>(
    `SELECT * FROM ${table} ORDER BY detail_code`,
  );

/** The decisions as [account, position, receipt, kind, who, when, why, version]. */
async function decisions(tx: Tx) {
  const rows = await tx.$queryRawUnsafe<Record<string, unknown>[]>(
    'SELECT * FROM customer_account_receipt_decision ORDER BY detail_code, position',
  );
  return rows.map((row) => [
    row.detail_code,
    row.position,
    row.receipt_reference,
    row.kind,
    `${String(row.by_user_id)} ${String(row.by_name)}`,
    (row.made_at as Date).toISOString(),
    row.reason,
    row.version,
  ]);
}

/** The rows of `table` for one account in their order, keyed as Prisma answers them: its client reads the stack's own schema, never the scratch one. */
async function childrenOf(tx: Tx, table: string, code: string) {
  const rows = await tx.$queryRawUnsafe<Record<string, unknown>[]>(
    `SELECT * FROM ${table} WHERE detail_code = '${code}' ORDER BY position`,
  );
  return rows.map((row) => camelCased(row));
}

const camelCased = (row: Record<string, unknown>) =>
  Object.fromEntries(
    Object.entries(row).map(([column, value]) => [
      column.replaceAll(/_([a-z])/g, (_, letter: string) =>
        letter.toUpperCase(),
      ),
      value,
    ]),
  );

/** The account as the app loads it after the migration, through its own mapper and checks. */
async function loaded(tx: Tx, code: string): Promise<CustomerAccount> {
  const accounts = await rowsOf(tx, 'customer_account');
  const row = accounts.find((each) => each.detail_code === code)!;
  const rows = await childrenOf(tx, 'customer_account_settlement', code);
  // That schema has no opening obligations, so no column or relation of theirs
  // answers: both are stated empty, as Prisma would answer them today.
  const settlements = rows.map((each) => ({
    ...each,
    openingObligationId: null,
  }));
  const receiptDecisions = await childrenOf(
    tx,
    'customer_account_receipt_decision',
    code,
  );
  return CustomerAccount.fromPersistence(
    toAccountState({
      ...camelCased(row),
      settlements,
      receiptDecisions,
      chequeWaits: [],
      returnDecisions: [],
      openingObligations: [],
    } as unknown as Parameters<typeof toAccountState>[0]),
  );
}

const YASHAR = 'u-1 یاشار';
const KARIMI = 'u-2 کریمی';
const FARHADI = 'u-3 فرهادی';

describe('the finance_receipt_triage migration', () => {
  const prisma = new PrismaService();

  afterAll(async () => {
    await prisma.$disconnect();
  });

  async function migrated(
    rows: string,
    work: (tx: Tx) => Promise<void>,
  ): Promise<void> {
    await onSchemaBefore(prisma, MIGRATION, async (tx) => {
      await tx.$executeRawUnsafe(rows);
      await tx.$executeRawUnsafe(migrationSql(MIGRATION));
      await work(tx);
    });
  }

  it.each([
    [
      'keeps a receipt set aside so',
      setAside('A', 0, 'rcp-1', 1),
      [['A', 0, 'rcp-1', 'set-aside', YASHAR, at(1), 'تعدیل مس', 1]],
    ],
    [
      'allocates one brought back to sales, by who brought it back',
      setAside('A', 0, 'rcp-1', 1, true),
      [
        ['A', 0, 'rcp-1', 'set-aside', YASHAR, at(1), 'تعدیل مس', 1],
        ['A', 1, 'rcp-1', 'to-sales', KARIMI, at(3), 'اشتباه', 3],
      ],
    ],
    [
      'allocates one an active allocation uses to sales, as its earliest active use was made',
      settlement('A', 0, 'allocation', 'rcp-1', 1, true) +
        settlement('A', 1, 'allocation', 'rcp-1', 3) +
        settlement('A', 2, 'credit-move', 'rcp-1', 4),
      [['A', 0, 'rcp-1', 'to-sales', FARHADI, at(3), USED_BEFORE, 3]],
    ],
    [
      'allocates one only an active credit move uses to sales',
      settlement('A', 0, 'credit-move', 'rcp-1', 2),
      [['A', 0, 'rcp-1', 'to-sales', FARHADI, at(2), USED_BEFORE, 2]],
    ],
    [
      'decides nothing on one whose only allocation was undone',
      settlement('A', 0, 'allocation', 'rcp-1', 1, true),
      [],
    ],
    [
      'decides nothing on one only the history names, or for a settlement from no receipt',
      settlement('A', 0, 'credit-spend', null, 2) +
        `INSERT INTO customer_account_entry (detail_code, position, action, by_user_id, by_name, occurred_at, version, receipt_reference)
           VALUES ('A', 0, 'allocate', 'u-3', 'فرهادی', '${at(1)}', 1, 'rcp-1');`,
      [],
    ],
    [
      'decides once on one brought back and used since',
      setAside('A', 0, 'rcp-1', 1, true) +
        settlement('A', 0, 'allocation', 'rcp-1', 4),
      [
        ['A', 0, 'rcp-1', 'set-aside', YASHAR, at(1), 'تعدیل مس', 1],
        ['A', 1, 'rcp-1', 'to-sales', KARIMI, at(3), 'اشتباه', 3],
      ],
    ],
  ])('%s', async (_, rows, expected) => {
    await migrated(account('A', 9) + rows, async (tx) => {
      expect(await decisions(tx)).toEqual(expected);
    });
  });

  it('numbers each account’s decisions from 0, in the order of their acts, and leaves accounts the app loads', async () => {
    await migrated(
      account('A', 9) +
        account('B', 5) +
        setAside('A', 0, 'rcp-2', 2, true) +
        setAside('A', 1, 'rcp-2', 6) +
        settlement('A', 0, 'allocation', 'rcp-1', 1) +
        settlement('A', 1, 'allocation', 'rcp-3', 3) +
        settlement('B', 0, 'credit-move', 'rcp-5', 5) +
        settlement('B', 1, 'credit-move', 'rcp-4', 5),
      async (tx) => {
        const made = await decisions(tx);

        expect(made.map((each) => each.slice(0, 4))).toEqual([
          ['A', 0, 'rcp-1', 'to-sales'],
          ['A', 1, 'rcp-2', 'set-aside'],
          ['A', 2, 'rcp-3', 'to-sales'],
          ['A', 3, 'rcp-2', 'to-sales'],
          ['A', 4, 'rcp-2', 'set-aside'],
          ['B', 0, 'rcp-4', 'to-sales'],
          ['B', 1, 'rcp-5', 'to-sales'],
        ]);
        const [a, b] = [await loaded(tx, 'A'), await loaded(tx, 'B')];
        expect(
          ['rcp-1', 'rcp-2', 'rcp-3', 'rcp-4'].map((each) =>
            a.receiptStateOf(each),
          ),
        ).toEqual(['to-sales', 'set-aside', 'to-sales', 'pending']);
        expect(
          ['rcp-4', 'rcp-5'].map((each) => b.receiptStateOf(each)),
        ).toEqual(['to-sales', 'to-sales']);
      },
    );
  });

  it('changes neither the accounts’ versions nor the old set-asides', async () => {
    await onSchemaBefore(prisma, MIGRATION, async (tx) => {
      await tx.$executeRawUnsafe(
        account('A', 7) +
          setAside('A', 0, 'rcp-1', 1, true) +
          settlement('A', 0, 'allocation', 'rcp-2', 5),
      );
      const before = [
        await rowsOf(tx, 'customer_account'),
        await rowsOf(tx, 'customer_account_set_aside'),
      ];

      await tx.$executeRawUnsafe(migrationSql(MIGRATION));

      expect([
        await rowsOf(tx, 'customer_account'),
        await rowsOf(tx, 'customer_account_set_aside'),
      ]).toEqual(before);
      expect(before[0]).toEqual([
        { detail_code: 'A', opening_credit: 0n, version: 7 },
      ]);
    });
  });

  it('refuses a decision of any other kind', async () => {
    await migrated(account('A', 1), async (tx) => {
      await expect(
        tx.$executeRawUnsafe(`
          INSERT INTO customer_account_receipt_decision (id, detail_code, position, receipt_reference, kind, by_user_id, by_name, made_at, version)
            VALUES ('d-1', 'A', 0, 'rcp-1', 'pending', 'u-1', 'یاشار', now(), 1)`),
      ).rejects.toThrow('customer_account_receipt_decision_kind_check');
    });
  });
});
