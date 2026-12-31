import { Injectable, inject } from '@angular/core';
import { map, Observable } from 'rxjs';

import {
  ClassifyProductDto,
  ProductControllerList200Item,
  RegisterProductDto,
  UpdateProductDto,
} from '../../api/model';
import { ProductsService } from '../../api/products/products.service';

/**
 * How a product's full name is made: `'automatic'` — its family's name and its values, as the
 * family's name order and allowed values say; `'manual'` — its `name`, whole (issues #141, #149).
 */
export type ProductNaming = 'automatic' | 'manual';

/** The value a product has for one attribute of its family. */
export interface AppProductAttributeValue {
  readonly attributeId: string;
  readonly attributeName: string;
  readonly valueId: string;
  readonly valueName: string;
}

/**
 * A product, a leaf of the product tree. `fullName` and `fullCode` (the codes joined by «/») are
 * the server's, and the full name is what every other page shows. `name` is the typed name of a
 * manually named product, empty in automatic naming.
 *
 * Its family and its values are chosen once, and decide where it sits in the tree. A product from
 * before families (issue #149), or registered as temporary, is **unclassified** until `classify`: no
 * family, no values, at the root, with a manual name ending in « *» and a `TMP-<n>` code.
 */
export interface AppProduct {
  readonly id: string;
  readonly name: string;
  readonly naming: ProductNaming;
  readonly code: string | null;
  /** The folder it is filed in — `null` at the root. */
  readonly folderId: string | null;
  readonly fullName: string;
  readonly fullCode: string | null;
  readonly familyId: string | null;
  readonly familyName: string | null;
  /** In the family's tree order; empty for an unclassified product. */
  readonly attributes: readonly AppProductAttributeValue[];
}

export function toAppProduct(item: ProductControllerList200Item): AppProduct {
  return {
    id: item.id ?? '',
    name: item.name ?? '',
    naming: item.naming ?? 'automatic',
    code: item.code ?? null,
    folderId: item.folderId ?? null,
    fullName: item.fullName ?? item.name ?? '',
    fullCode: item.fullCode ?? null,
    familyId: item.familyId ?? null,
    familyName: item.familyName ?? null,
    attributes: item.attributes ?? [],
  };
}

/**
 * The products of the product tree — Management, the Factory Manager and the System Admin write,
 * every production role reads. Every writing method here
 * 401s or 403s for anyone else — see `features/products` for how the UI turns that into an
 * access-denied state. A product has no composition: its MIs hold it
 * (`core/manufacturing-instructions/`).
 */
@Injectable({ providedIn: 'root' })
export class ProductsGateway {
  private readonly api = inject(ProductsService);

  list(): Observable<AppProduct[]> {
    return this.api.productControllerList().pipe(map((items) => items.map(toAppProduct)));
  }

  /** Answers the product as registered, so the page can offer its MI straight away (issue #128). */
  register(product: RegisterProductDto): Observable<AppProduct> {
    return this.api.productControllerRegister(product).pipe(map(toAppProduct));
  }

  /** `code` only to change it: absent, the product keeps the one it has. */
  update(id: string, changes: UpdateProductDto): Observable<void> {
    return this.api.productControllerUpdate(id, changes);
  }

  /** Files a product without a family under one, in place: its id stays, its name and code do not. */
  classify(id: string, body: ClassifyProductDto): Observable<AppProduct> {
    return this.api.productControllerClassify(id, body).pipe(map(toAppProduct));
  }

  delete(id: string): Observable<void> {
    return this.api.productControllerDelete(id);
  }
}
