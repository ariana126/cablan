import { Injectable, inject } from '@angular/core';
import { map, Observable } from 'rxjs';

import {
  AddProductFamilyAttributeDto,
  ProductFamilyControllerList200Item,
  RegisterProductFamilyDto,
  SetAllowedValuesDto,
  UpdateProductFamilyDto,
} from '../../api/model';
import { ProductFamiliesService } from '../../api/product-families/product-families.service';

/** A value a family allows, and whether it is part of the names made automatically. */
export interface AppAllowedValue {
  readonly valueId: string;
  readonly name: string;
  readonly showInName: boolean;
}

/** The values allowed for one attribute — in one branch, or in every branch without a list. */
export interface AppAllowedValues {
  readonly attributeId: string;
  /** A value id for each attribute before this one, in tree order; `null`: all branches. */
  readonly branch: readonly string[] | null;
  readonly values: readonly AppAllowedValue[];
}

/**
 * A product family — «کابل شبکه» — and the structure its products are filed and named by.
 * `product-family-rules.ts` answers what it allows.
 */
export interface AppProductFamily {
  readonly id: string;
  readonly name: string;
  readonly productCount: number;
  /** In tree order: each is one level of the product tree below the family. */
  readonly attributes: readonly { readonly id: string; readonly name: string }[];
  /** The same attributes' ids, in the order automatic names list their values. */
  readonly nameOrder: readonly string[];
  readonly allowedValues: readonly AppAllowedValues[];
}

/** A structure change without its `confirmed` flag, which the gateway adds. */
export type ProductFamilyChanges = Omit<UpdateProductFamilyDto, 'confirmed'>;
export type AllowedValuesChange = Omit<SetAllowedValuesDto, 'confirmed'>;
export type FamilyAttributeAddition = Omit<AddProductFamilyAttributeDto, 'confirmed'>;

function toAppProductFamily(item: ProductFamilyControllerList200Item): AppProductFamily {
  return {
    id: item.id ?? '',
    name: item.name ?? '',
    productCount: item.productCount ?? 0,
    attributes: item.attributes ?? [],
    nameOrder: item.nameOrder ?? [],
    allowedValues: item.allowedValues ?? [],
  };
}

const withConfirmation = <T extends object>(change: T, confirmed: boolean) =>
  confirmed ? { ...change, confirmed } : change;

/**
 * The product families (issue #149). Everyone who reads products reads them; the System Admin and
 * the Factory Manager write. A change of a family's structure alters its products' names, paths and
 * codes, so the API first refuses it with `product-classification-change-unconfirmed`, naming them;
 * sent again with `confirmed` it applies (`classification-change.ts`).
 */
@Injectable({ providedIn: 'root' })
export class ProductFamiliesGateway {
  private readonly api = inject(ProductFamiliesService);

  list(): Observable<AppProductFamily[]> {
    return this.api
      .productFamilyControllerList()
      .pipe(map((items) => items.map(toAppProductFamily)));
  }

  /** Answers the new family's id. */
  register(family: RegisterProductFamilyDto): Observable<string> {
    return this.api
      .productFamilyControllerRegister(family)
      .pipe(map((created) => created.id ?? ''));
  }

  update(id: string, changes: ProductFamilyChanges, confirmed: boolean): Observable<void> {
    return this.api.productFamilyControllerUpdate(id, withConfirmation(changes, confirmed));
  }

  delete(id: string): Observable<void> {
    return this.api.productFamilyControllerDelete(id);
  }

  /** The whole list of one branch; `values: null` drops it, so the branch follows the general one. */
  setAllowedValues(id: string, change: AllowedValuesChange, confirmed: boolean): Observable<void> {
    return this.api.productFamilyControllerSetAllowedValues(
      id,
      withConfirmation(change, confirmed),
    );
  }

  addAttribute(
    id: string,
    addition: FamilyAttributeAddition,
    confirmed: boolean,
  ): Observable<void> {
    return this.api.productFamilyControllerAddAttribute(id, withConfirmation(addition, confirmed));
  }

  removeAttribute(id: string, attributeId: string): Observable<void> {
    return this.api.productFamilyControllerRemoveAttribute(id, attributeId);
  }
}
