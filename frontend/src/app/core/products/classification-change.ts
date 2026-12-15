import { PROBLEM, toProblemDetails } from '../http/problem-details';

/** What a change of the product classification does to one product. */
export interface ProductChange {
  readonly id: string;
  readonly fullName: string;
  readonly newFullName: string;
  readonly fullCode: string;
  readonly newFullCode: string;
  /** The names of the folders it sits in, from the family down. */
  readonly path: readonly string[];
  readonly newPath: readonly string[];
  /** An MI is registered for it, so what it is copied into changes too. */
  readonly inUse: boolean;
}

/**
 * The products a change would alter, when the API asks for it to be confirmed (409
 * `product-classification-change-unconfirmed`) — not a failure: the same request is sent again with
 * `confirmed` once the visitor agrees. `undefined` for any other error.
 */
export function unconfirmedChanges(error: unknown): ProductChange[] | undefined {
  const problem = toProblemDetails(error);
  if (problem?.type !== PROBLEM.productClassificationChangeUnconfirmed) {
    return undefined;
  }
  return (problem.products ?? []).map((item) => toProductChange(item as Partial<ProductChange>));
}

function toProductChange(item: Partial<ProductChange>): ProductChange {
  const fullName = item.fullName ?? '';
  const fullCode = item.fullCode ?? '';
  const path = item.path ?? [];
  return {
    id: item.id ?? '',
    fullName,
    newFullName: item.newFullName ?? fullName,
    fullCode,
    newFullCode: item.newFullCode ?? fullCode,
    path,
    newPath: item.newPath ?? path,
    inUse: item.inUse ?? false,
  };
}
