import { Injectable, inject } from '@angular/core';
import { map, Observable } from 'rxjs';

import { ProductFolderControllerList200Item, UpdateProductFolderDto } from '../../api/model';
import { ProductFoldersService } from '../../api/product-folders/product-folders.service';

/**
 * A folder of the product tree, every field present. `name` and `code` are its own segment;
 * `fullName`/`fullCode` its path's, joined by a space and by «/».
 */
export interface AppProductFolder {
  readonly id: string;
  /** The folder it sits in — `null` at the root. */
  readonly parentId: string | null;
  readonly name: string;
  readonly code: string;
  readonly fullName: string;
  readonly fullCode: string;
}

function toAppProductFolder(item: ProductFolderControllerList200Item): AppProductFolder {
  return {
    id: item.id ?? '',
    parentId: item.parentId ?? null,
    name: item.name ?? '',
    code: item.code ?? '',
    fullName: item.fullName ?? '',
    fullCode: item.fullCode ?? '',
  };
}

/**
 * The folders of the product tree. They are a projection of the product families and their values
 * (issue #149): the server makes, names, moves and removes them, so the one thing to write is a
 * folder's code — the System Admin's alone. `features/products` words the refusals.
 */
@Injectable({ providedIn: 'root' })
export class ProductFoldersGateway {
  private readonly api = inject(ProductFoldersService);

  list(): Observable<AppProductFolder[]> {
    return this.api
      .productFolderControllerList()
      .pipe(map((items) => items.map(toAppProductFolder)));
  }

  update(id: string, changes: UpdateProductFolderDto): Observable<void> {
    return this.api.productFolderControllerUpdate(id, changes);
  }
}
