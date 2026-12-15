import { Injectable, inject } from '@angular/core';
import { map, Observable } from 'rxjs';

import {
  ProductControllerList200Item,
  RegisterProductDto,
  UpdateProductDto,
} from '../../api/model';
import { ProductsService } from '../../api/products/products.service';

/**
 * How a product's full name is made (issue #141): `'path'` — its folders' names, then its own
 * `name` (an optional closing phrase), joined by a space; `'manual'` — its `name`, whole.
 */
export type ProductNaming = 'path' | 'manual';

/**
 * A product, a leaf of the product tree. `name` and `code` are its **own** segment; `fullName`
 * and `fullCode` (the codes joined by «/») are the server's, and the full name is what every other
 * page shows. `naming` says what `name` is: the closing phrase after the folders' names (path
 * naming, possibly empty) or the whole full name (manual). The server assigns the code (issue
 * #148); `code`/`fullCode` are `null` only for a product from before the tree that has none yet.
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
}

function toAppProduct(item: ProductControllerList200Item): AppProduct {
  return {
    id: item.id ?? '',
    name: item.name ?? '',
    naming: item.naming ?? 'path',
    code: item.code ?? null,
    folderId: item.folderId ?? null,
    fullName: item.fullName ?? item.name ?? '',
    fullCode: item.fullCode ?? null,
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

  /** `code` only to change it: absent, the product keeps the one it has, and one that moves to
   * another folder gets that folder's. */
  update(id: string, changes: UpdateProductDto): Observable<void> {
    return this.api.productControllerUpdate(id, changes);
  }

  delete(id: string): Observable<void> {
    return this.api.productControllerDelete(id);
  }
}
