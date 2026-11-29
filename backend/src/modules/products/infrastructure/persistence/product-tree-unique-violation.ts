import { Prisma } from '@prisma/client';

/**
 * Postgres refusing a write on one of the product tree's unique indexes,
 * read through the `PrismaPg` driver adapter — which names the columns of a
 * P2002 at `meta.driverAdapterError.cause.constraint.fields`, not at
 * `meta.target`.
 */
export function uniqueViolationFields(error: unknown): readonly string[] {
  if (
    !(error instanceof Prisma.PrismaClientKnownRequestError) ||
    error.code !== 'P2002'
  ) {
    return [];
  }
  const meta = error.meta as
    | {
        driverAdapterError?: {
          cause?: { constraint?: { fields?: string[] } };
        };
      }
    | undefined;
  return meta?.driverAdapterError?.cause?.constraint?.fields ?? [];
}

/** Whether the violation is on exactly these columns, in any order. */
export function isUniqueViolationOn(
  error: unknown,
  columns: readonly string[],
): boolean {
  const fields = uniqueViolationFields(error);
  return (
    fields.length === columns.length &&
    columns.every((column) => fields.includes(column))
  );
}

/** Which deferred product-tree unique a clash broke, and the value taken. */
export interface FullPathClash {
  readonly column: 'full_name' | 'full_code';
  readonly value: string;
}

const CONSTRAINTS = {
  full_name: 'product_full_name_key',
  full_code: 'product_full_code_key',
} as const;

/**
 * A clash on `product.full_name` or `product.full_code`. Those two uniques
 * are `DEFERRABLE INITIALLY DEFERRED` (the `product_tree` migration), so
 * Postgres refuses them only when the unit of work **commits** — outside any
 * repository's `save()`, which therefore cannot translate them. Whatever
 * shape the refusal takes by then (a P2002 naming the column, or the commit's
 * own error, carrying the constraint's name and Postgres' "Key (full_name)=
 * (…) already exists" detail somewhere along its `cause` chain), this finds
 * it, for `ProductsExceptionMapper` to turn into the 409.
 */
export function fullPathClashIn(error: unknown): FullPathClash | null {
  for (const column of ['full_name', 'full_code'] as const) {
    if (isUniqueViolationOn(error, [column])) {
      return { column, value: valueIn(error, column) ?? '' };
    }
    const text = textOf(error);
    if (
      text.includes(CONSTRAINTS[column]) ||
      text.includes(`Key (${column})=`)
    ) {
      return { column, value: valueIn(error, column) ?? '' };
    }
  }
  return null;
}

/** Every message, detail and constraint name along the error's causes. */
function textOf(error: unknown, depth = 0): string {
  if (error === null || typeof error !== 'object' || depth > 5) {
    return '';
  }
  const record = error as Record<string, unknown>;
  const own = ['message', 'detail', 'constraint', 'originalMessage']
    .map((key) => record[key])
    .filter((value): value is string => typeof value === 'string');
  const meta = record.meta;
  return [
    ...own,
    textOf(record.cause, depth + 1),
    meta === undefined ? '' : JSON.stringify(meta),
  ].join('\n');
}

const DETAILS = {
  full_name: /Key \(full_name\)=\((.*)\) already exists/,
  full_code: /Key \(full_code\)=\((.*)\) already exists/,
} as const;

function valueIn(
  error: unknown,
  column: 'full_name' | 'full_code',
): string | null {
  const match = DETAILS[column].exec(textOf(error));
  return match === null ? null : match[1];
}
