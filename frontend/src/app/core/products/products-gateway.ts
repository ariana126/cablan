import { Injectable, inject } from '@angular/core';
import { map, Observable } from 'rxjs';

import {
  ProductControllerList200Item,
  RegisterProductDto,
  UpdateProductDto,
} from '../../api/model';
import { ProductsService } from '../../api/products/products.service';

/** The shape this app works with — every field always present, unlike the generated response item. */
export interface AppProductMaterial {
  readonly id: string;
  readonly name: string;
}

export interface AppProductComponent {
  readonly id: string;
  readonly name: string;
  readonly materials: AppProductMaterial[];
}

/**
 * How a product's full name is made (issue #141): `'path'` — its folders' names, then its own
 * `name` (an optional closing phrase), joined by a space; `'manual'` — its `name`, whole.
 */
export type ProductNaming = 'path' | 'manual';

/**
 * A product, a leaf of the product tree. `name` and `code` are its **own** segment; `fullName`
 * and `fullCode` (the codes joined by «/») are the server's, and the full name is what every other
 * page shows. `naming` says what `name` is: the closing phrase after the folders' names (path
 * naming, possibly empty) or the whole full name (manual). `code`/`fullCode` are `null` only for a
 * product from before the tree that the carry-over has not reached yet.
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
  readonly components: AppProductComponent[];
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
    components: (item.components ?? []).map((component) => ({
      id: component.id ?? '',
      name: component.name ?? '',
      materials: (component.materials ?? []).map((material) => ({
        id: material.id ?? '',
        name: material.name ?? '',
      })),
    })),
  };
}

/**
 * The products of the product tree — Management, the Factory Manager and the System Admin write,
 * every production role reads. Every writing method here
 * 401s or 403s for anyone else — see `features/products` for how the UI turns that into an
 * access-denied state. Registering or editing a product always creates its components and their
 * materials inline; there is no endpoint to attach an existing master `Component`/`Material` row.
 */
@Injectable({ providedIn: 'root' })
export class ProductsGateway {
  private readonly api = inject(ProductsService);

  list(): Observable<AppProduct[]> {
    return this.api.productControllerList().pipe(map((items) => items.map(toAppProduct)));
  }

  /** Answers the product as registered — ids, components and materials included — so the page
   * can offer its standard BOM straight away (issue #128). */
  register(product: RegisterProductDto): Observable<AppProduct> {
    return this.api.productControllerRegister(product).pipe(map(toAppProduct));
  }

  update(id: string, changes: UpdateProductDto): Observable<void> {
    return this.api.productControllerUpdate(id, changes);
  }

  delete(id: string): Observable<void> {
    return this.api.productControllerDelete(id);
  }
}
