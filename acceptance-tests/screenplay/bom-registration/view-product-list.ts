import { QuestionAdapter, Task } from '@serenity-js/core';
import { GetRequest, LastResponse, Send } from '@serenity-js/rest';
import { ProductNaming } from './product-details';

/** One attribute of a product, with the value it was registered with. */
export interface ProductAttributeValue {
  attributeId: string;
  attributeName: string;
  valueId: string;
  valueName: string;
}

/** `GET products` (plan `2026-12-15-product-classification.md`, Contract). */
export interface ProductSummary {
  id: string;
  /** Empty for an automatically named product; the full name of a manually named one. */
  name: string;
  code: string | null;
  /** The last folder of its path; null at the root, where only an unclassified product is. */
  folderId: string | null;
  fullName: string;
  fullCode: string | null;
  naming: ProductNaming;
  /** Null for a product from before the classification, which has no family. */
  familyId: string | null;
  familyName: string | null;
  /** In the family's tree order; empty for an unclassified product. */
  attributes: ProductAttributeValue[];
}

export const ViewProductList = (): Task =>
  Task.where(
    '#actor views the product list',
    Send.a(GetRequest.to('products')),
  );

/** The list from the last `ViewProductList()` — call that first. */
export const TheProductList = (): QuestionAdapter<ProductSummary[]> =>
  LastResponse.body<ProductSummary[]>();
