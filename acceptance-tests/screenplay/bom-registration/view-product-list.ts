import { QuestionAdapter, Task } from '@serenity-js/core';
import { GetRequest, LastResponse, Send } from '@serenity-js/rest';
import { ProductNaming } from './product-details';

/**
 * Matches the dispatch's HTTP surface for `GET /api/products` — a list read model shaped like
 * `{ id, name, code, folderId, fullName, fullCode, naming }[]` — with no composition since MIs
 * (plan `2026-12-07-manufacturing-information.md`). No
 * `products` backend module exists yet at the time this was written (it's being built in parallel
 * against the same dispatch), so this is a contract to build against, not a confirmed one — unlike
 * `screenplay/bom-registration/view-component-list.ts#ComponentSummary`, which was written against
 * an already-shipped module.
 */
export interface MaterialInComponentSummary {
  id: string;
  name: string;
}

export interface ComponentInProductSummary {
  id: string;
  name: string;
  materials: MaterialInComponentSummary[];
}

export interface ProductSummary {
  id: string;
  /** The product's own name — its last path segment (product tree). */
  name: string;
  /** Product tree (`docs/superpowers/plans/2026-11-28-product-tree.md`, Contract): the own code,
   * the folder (null at the root), and the full name and code built from the path. `code` and
   * `fullCode` are null only for a product from before the tree, until the carry-over runs. */
  code: string | null;
  folderId: string | null;
  fullName: string;
  fullCode: string | null;
  /** Issue #141: how the full name is made. A product from before manual naming is `path`. */
  naming: ProductNaming;
}

export const ViewProductList = (): Task =>
  Task.where(
    '#actor views the product list',
    Send.a(GetRequest.to('products')),
  );

/** The list from the last `ViewProductList()` — call that first. */
export const TheProductList = (): QuestionAdapter<ProductSummary[]> =>
  LastResponse.body<ProductSummary[]>();
