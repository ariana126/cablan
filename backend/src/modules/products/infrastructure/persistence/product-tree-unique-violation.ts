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

/** What a clash found at commit says is taken, and the value. */
export interface DeferredClash {
  readonly taken: 'full-name' | 'code';
  readonly value: string;
}

/** The product tree's uniques checked only when the unit of work commits. */
const DEFERRED_UNIQUES = [
  {
    taken: 'full-name',
    constraint: 'product_full_name_key',
    columns: ['full_name'],
    detail: /Key \(full_name\)=\((.*)\) already exists/,
  },
  {
    taken: 'code',
    constraint: 'product_full_code_key',
    columns: ['full_code'],
    detail: /Key \(full_code\)=\((.*)\) already exists/,
  },
  {
    taken: 'code',
    constraint: 'product_folder_parent_id_code_key',
    columns: ['parent_id', 'code'],
    detail: /Key \(parent_id, code\)=\(.*, (.*)\) already exists/,
  },
] as const;

/**
 * A clash of two products' full names or full codes, or of two folders' codes
 * under one parent. Those uniques are `DEFERRABLE INITIALLY DEFERRED`, so
 * Postgres refuses them only when the unit of work **commits** — outside any
 * repository's `save()`, which therefore cannot translate them. Whatever
 * shape the refusal takes by then (a P2002 naming the columns, or the
 * commit's own error, carrying the constraint's name and Postgres' "Key
 * (full_name)=(…) already exists" detail somewhere along its `cause` chain),
 * this finds it, for `ProductsExceptionMapper` to turn into the 409. Two
 * folders' *names* clashing is no request's fault: the locks keep one folder
 * from being made twice.
 */
export function deferredClashIn(error: unknown): DeferredClash | null {
  const text = textOf(error);
  for (const { taken, constraint, columns, detail } of DEFERRED_UNIQUES) {
    const match = detail.exec(text);
    if (
      match !== null ||
      text.includes(constraint) ||
      isUniqueViolationOn(error, columns)
    ) {
      return { taken, value: match?.[1] ?? '' };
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
