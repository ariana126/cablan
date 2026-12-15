import { Injectable, inject } from '@angular/core';
import { map, Observable } from 'rxjs';

import {
  CreateProductFolderDto,
  ProductFolderControllerList200Item,
  UpdateProductFolderDto,
} from '../../api/model';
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
 * The folders of the product tree. Writes are Management's, the Factory Manager's and the System
 * Admin's. The API assigns every code, on registration and on a move (issue #148), and refuses
 * whatever the tree does not allow (a folder in use, a name taken under the same parent, a full
 * parent, a move into itself); `features/products` words the refusal.
 */
@Injectable({ providedIn: 'root' })
export class ProductFoldersGateway {
  private readonly api = inject(ProductFoldersService);

  list(): Observable<AppProductFolder[]> {
    return this.api
      .productFolderControllerList()
      .pipe(map((items) => items.map(toAppProductFolder)));
  }

  /** Answers the new folder's id. */
  register(folder: CreateProductFolderDto): Observable<string> {
    return this.api
      .productFolderControllerRegister(folder)
      .pipe(map((created) => created.id ?? ''));
  }

  /** `code` only to change it: absent, the folder keeps the one it has. */
  update(id: string, changes: UpdateProductFolderDto): Observable<void> {
    return this.api.productFolderControllerUpdate(id, changes);
  }

  /** Into the folder `parentId`, or to the root when it is `null`; everything below goes along, and
   * the destination gives it its code. */
  move(id: string, parentId: string | null): Observable<void> {
    return this.api.productFolderControllerMove(id, { parentId });
  }

  /** How many folders deleting this one removes — itself and every folder below it. */
  deletionCount(id: string): Observable<number> {
    return this.api
      .productFolderControllerDeletion(id)
      .pipe(map((deletion) => deletion.folderCount ?? 0));
  }

  delete(id: string): Observable<void> {
    return this.api.productFolderControllerDelete(id);
  }
}
