import { Injectable, inject } from '@angular/core';
import { map, Observable } from 'rxjs';

import { ProductAttributeControllerList200Item } from '../../api/model';
import { ProductAttributesService } from '../../api/product-attributes/product-attributes.service';

/** One value of an attribute — «مس», «0.52». Its name is an identifier, digits as written. */
export interface AppAttributeValue {
  readonly id: string;
  readonly name: string;
}

/** An attribute products are told apart by — «جنس هادی» — and every value it may have anywhere. */
export interface AppProductAttribute {
  readonly id: string;
  readonly name: string;
  readonly values: readonly AppAttributeValue[];
}

function toAppProductAttribute(item: ProductAttributeControllerList200Item): AppProductAttribute {
  return { id: item.id ?? '', name: item.name ?? '', values: item.values ?? [] };
}

/**
 * The product attributes and their values (issue #149), shared by every product family. Everyone
 * who reads products reads them; the System Admin and the Factory Manager write. Renaming a value
 * renames products, so it is the one write that may answer
 * `product-classification-change-unconfirmed` (`classification-change.ts`).
 */
@Injectable({ providedIn: 'root' })
export class ProductAttributesGateway {
  private readonly api = inject(ProductAttributesService);

  list(): Observable<AppProductAttribute[]> {
    return this.api
      .productAttributeControllerList()
      .pipe(map((items) => items.map(toAppProductAttribute)));
  }

  /** Answers the new attribute's id. */
  register(name: string): Observable<string> {
    return this.api
      .productAttributeControllerRegister({ name })
      .pipe(map((created) => created.id ?? ''));
  }

  rename(id: string, name: string): Observable<void> {
    return this.api.productAttributeControllerRename(id, { name });
  }

  delete(id: string): Observable<void> {
    return this.api.productAttributeControllerDelete(id);
  }

  /** Answers the new value's id. */
  addValue(id: string, name: string): Observable<string> {
    return this.api
      .productAttributeControllerAddValue(id, { name })
      .pipe(map((created) => created.id ?? ''));
  }

  renameValue(id: string, valueId: string, name: string, confirmed: boolean): Observable<void> {
    return this.api.productAttributeControllerRenameValue(
      id,
      valueId,
      confirmed ? { name, confirmed } : { name },
    );
  }

  deleteValue(id: string, valueId: string): Observable<void> {
    return this.api.productAttributeControllerRemoveValue(id, valueId);
  }
}
