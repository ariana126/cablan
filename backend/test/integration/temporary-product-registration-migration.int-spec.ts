import { PrismaService } from '@framework/infrastructure';
import { migrationSql } from '@products/infrastructure/testing/migration-sql';

import {
  onSchemaBefore,
  onSharedSchemaBefore,
  Tx,
} from './support/scratch-schema';

// The `temporary_product_registration` migration (issue #152) against real
// Postgres: the switch starts off, at the highest TMP-<n> ever used.

const MIGRATION = 'temporary_product_registration';

const product = (id: string, code: string) => `
  INSERT INTO product (id, folder_id, name, code, full_name, full_code, naming, updated_at)
    VALUES ('${id}', NULL, '${id}', '${code}', '${id}', '${code}', 'manual', now());`;

const folder = (id: string, code: string) => `
  INSERT INTO product_folder (id, parent_id, name, code, updated_at)
    VALUES ('${id}', NULL, '${id}', '${code}', now());`;

/** An audit entry with one line. */
const audited = (
  id: string,
  recordType: string,
  field: string,
  previousValue: string,
  newValue: string,
) => `
  INSERT INTO audit_log_entry (id, occurred_at, actor_id, actor_name, record_type, record_id, action)
    VALUES ('${id}', now(), 'u-1', 'یاشار', '${recordType}', 'r-${id}', 'Edited');
  INSERT INTO audit_log_entry_change (id, audit_log_entry_id, field, previous_value, new_value)
    VALUES ('c-${id}', '${id}', '${field}', '${previousValue}', '${newValue}');`;

const registration = (tx: Tx) =>
  tx.$queryRawUnsafe(
    'SELECT id, enabled, last_number FROM temporary_product_registration',
  );

const startsAt = (lastNumber: number) => [
  {
    id: 'temporary-product-registration',
    enabled: false,
    last_number: lastNumber,
  },
];

describe('the temporary_product_registration migration', () => {
  const prisma = new PrismaService();

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it.each([
    ['on an empty database, at 0', '', 0],
    [
      'at the highest a product holds, compared as numbers',
      product('p-1', 'TMP-9') + product('p-2', 'TMP-12'),
      12,
    ],
    [
      'at the highest a folder holds',
      product('p-1', 'TMP-9') + folder('f-1', 'TMP-30'),
      30,
    ],
    [
      'at one a deleted product had',
      product('p-1', 'TMP-9') + audited('1', 'Product', 'code', 'TMP-253', ''),
      253,
    ],
    [
      'at one a folder was given once',
      audited('1', 'ProductFolder', 'code', '04', 'TMP-7'),
      7,
    ],
    [
      'past what is no TMP-<n> of the product tree',
      product('p-1', 'TMP-2') +
        product('p-2', 'TMP-B40') +
        product('p-3', 'tmp-41') +
        product('p-4', 'TMP-042') +
        product('p-5', 'TMP-') +
        product('p-6', '07') +
        audited('1', 'Material', 'code', 'TMP-43', '') +
        audited('2', 'Product', 'name', 'TMP-44', ''),
      2,
    ],
    [
      'past a number too long to keep',
      product('p-1', 'TMP-999999999') +
        product('p-2', 'TMP-1000000000') +
        audited('1', 'Product', 'code', 'TMP-99999999999999999999', ''),
      999_999_999,
    ],
  ])('starts off, %s', async (_, rows, lastNumber) => {
    await onSchemaBefore(prisma, MIGRATION, async (tx) => {
      if (rows !== '') {
        await tx.$executeRawUnsafe(rows);
      }

      await tx.$executeRawUnsafe(migrationSql(MIGRATION));

      expect(await registration(tx)).toEqual(startsAt(lastNumber));
    });
  });

  // During a rollout the old instance still writes. The seed reads everything
  // in one statement, so a deletion is seen whole or not at all.
  it('waits for no deletion under way, and counts its number', async () => {
    await onSharedSchemaBefore(prisma, MIGRATION, async (inSchema) => {
      await inSchema((tx) => tx.$executeRawUnsafe(product('p-1', 'TMP-9')));

      await inSchema(async (oldInstance) => {
        await oldInstance.$executeRawUnsafe('DELETE FROM product');
        await oldInstance.$executeRawUnsafe(
          audited('1', 'Product', 'code', 'TMP-9', ''),
        );
        await inSchema((tx) => tx.$executeRawUnsafe(migrationSql(MIGRATION)));
      });

      expect(await inSchema((tx) => registration(tx))).toEqual(startsAt(9));
    });
  });
});
