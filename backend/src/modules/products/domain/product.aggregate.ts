import { AggregateRoot, Identity } from '@framework/domain';

import { ProductDeleted } from './events/product-deleted.event';
import { ProductFullNameChanged } from './events/product-full-name-changed.event';
import { ProductMoved } from './events/product-moved.event';
import { ProductRegistered } from './events/product-registered.event';
import { ProductRenamed } from './events/product-renamed.event';
import { ProductName } from './value/product-name.vo';
import { ProductNaming } from './value/product-naming.vo';
import { TreeNodeCode } from './value/tree-node-code.vo';
import { TreePath } from './value/tree-path.vo';

/**
 * Where a stored product sits in the product tree: its folder (`null` for the
 * root) and the full name and code stored for it — stored, not computed at
 * read time, since other modules snapshot them and uniqueness is indexed on
 * them.
 */
export interface StoredProductLocation {
  readonly folderId: Identity | null;
  readonly fullName: string;
  /** `null` only for a product not yet carried over (see `code()`). */
  readonly fullCode: string | null;
}

export class Product extends AggregateRoot {
  private constructor(
    id: Identity,
    private _name: ProductName,
    // `null` only for a product stored before the product tree and not yet
    // carried over (`product_tree_backfill`); see `code()`.
    private _code: TreeNodeCode | null,
    private _location: StoredProductLocation,
    // Issue #141: how its full name is made from its name and its path.
    private _naming: ProductNaming,
  ) {
    super(id);
  }

  /**
   * A new product, a leaf at the end of `location` (the root when it leads
   * nowhere), its full name made by `naming` — never empty
   * (`ProductFullNameEmpty`). Its place among its siblings and its full
   * name's uniqueness are the handler's to check, under the parent's lock.
   */
  public static register(
    name: ProductName,
    code: TreeNodeCode,
    location: TreePath,
    naming: ProductNaming,
  ): Product {
    const placed = Product.locationAt(location, name, code, naming);
    const product = new Product(Identity.new(), name, code, placed, naming);
    product.recordThat(
      new ProductRegistered(
        product.id.asString(),
        name.asString(),
        code.asString(),
        placed.folderId?.asString() ?? null,
        placed.fullName,
        placed.fullCode,
      ),
    );
    return product;
  }

  /**
   * Rehydrates a `Product` from storage — for `PrismaProductRepository`'s
   * `toDomain()` only. Unlike `register()`, this records no event: loading
   * an existing row is not a new business fact.
   */
  public static fromPersistence(
    id: Identity,
    name: ProductName,
    code: TreeNodeCode | null,
    location: StoredProductLocation,
    naming: ProductNaming,
  ): Product {
    return new Product(id, name, code, { ...location }, naming);
  }

  /**
   * Gives the product its own name, code and naming, at the end of
   * `location` — its current folder's path, or another folder's for a move.
   * A change of name, code or naming is recorded as `ProductRenamed`, a
   * change of folder as `ProductMoved`, the rename first; nothing changed
   * records nothing. A code changed by a move is the move's (issue #148: the
   * destination gives it), so it is recorded there and not as a rename. A full name left empty is refused
   * (`ProductFullNameEmpty`), changing nothing.
   */
  public relocate(
    name: ProductName,
    code: TreeNodeCode,
    location: TreePath,
    naming: ProductNaming,
  ): void {
    const previousName = this._name;
    const previousCode = this._code;
    const previousNaming = this._naming;
    const previous = this._location;
    const next = Product.locationAt(location, name, code, naming);
    this._name = name;
    this._code = code;
    this._naming = naming;
    this._location = next;
    const moved = !Product.sameFolder(previous.folderId, next.folderId);
    const codeBefore = previousCode?.asString() ?? '';
    const codeAfterEdit = moved ? codeBefore : code.asString();
    if (
      !name.equals(previousName) ||
      codeAfterEdit !== codeBefore ||
      !naming.equals(previousNaming)
    ) {
      this.recordThat(
        new ProductRenamed(
          this.id.asString(),
          previousName.asString(),
          name.asString(),
          codeBefore,
          codeAfterEdit,
          previousNaming.asString(),
          naming.asString(),
        ),
      );
    }
    if (moved) {
      this.recordThat(
        new ProductMoved(
          this.id.asString(),
          previous.folderId?.asString() ?? null,
          next.folderId?.asString() ?? null,
          previous.fullName,
          next.fullName,
          previous.fullCode ?? '',
          next.fullCode,
          codeBefore,
          code.asString(),
        ),
      );
    }
  }

  /**
   * Takes the full name and code its folder's path now gives it, after the
   * folder `causedByFolderId` above it was renamed, re-coded or moved, and
   * records `ProductFullNameChanged` — its identity as people read it
   * changed, though nobody edited it. The same full name and code record
   * nothing. A product named by hand (issue #141) keeps its full name; only
   * its full code follows.
   */
  public followLocation(location: TreePath, causedByFolderId: Identity): void {
    this.assertSitsAtEndOf(location);
    const previous = this._location;
    const next = Product.locationAt(
      location,
      this._name,
      this.ownCode(),
      this._naming,
    );
    this._location = next;
    if (
      previous.fullName === next.fullName &&
      previous.fullCode === next.fullCode
    ) {
      return;
    }
    this.recordThat(
      new ProductFullNameChanged(
        this.id.asString(),
        previous.fullName,
        next.fullName,
        previous.fullCode ?? '',
        next.fullCode,
        causedByFolderId.asString(),
      ),
    );
  }

  /**
   * Hard delete: the handler refuses a product an MI references (issue
   * #94), so the row is removed outright by the repository's `delete()`
   * rather than kept behind a flag. Its recipe is its MIs' (ADR 0011), so
   * nothing of a composition goes with it.
   */
  public delete(): void {
    this.recordThat(
      new ProductDeleted(
        this.id.asString(),
        this._name.asString(),
        this._code?.asString() ?? null,
        this._location.fullName,
        this._location.fullCode,
      ),
    );
  }

  public name(): ProductName {
    return this._name;
  }

  /**
   * Its own code — `null` only for a product stored before the product tree
   * and not yet carried over: the `product_tree_backfill` migration gives
   * every such row one, so in production none is left; only the test stack
   * can still create one, to exercise that carry-over. Such a product sits
   * at the root, its name its full name, its full code `null` too.
   */
  public code(): TreeNodeCode | null {
    return this._code;
  }

  /** The folder the product sits in — `null` for the root. */
  public folderId(): Identity | null {
    return this._location.folderId;
  }

  /**
   * Whether an edit asking for this folder would move it (issue #137):
   * `null` is the root, and none given — or its own folder resent — is no
   * move.
   */
  public wouldMoveTo(folderId: Identity | null | undefined): boolean {
    return (
      folderId !== undefined &&
      !Product.sameFolder(folderId, this._location.folderId)
    );
  }

  /** How its full name is made (issue #141). */
  public naming(): ProductNaming {
    return this._naming;
  }

  /**
   * Its path's names and its own, joined by one space — or, named by hand,
   * its own name.
   */
  public fullName(): string {
    return this._location.fullName;
  }

  /**
   * The full name it would have at the end of `location`, as it is named —
   * what a folder above changing would give it.
   */
  public fullNameAt(location: TreePath): string {
    return this._naming.fullNameOf(location, this._name);
  }

  /** Its path's codes and its own, joined by `/` (`null` as `code()` is). */
  public fullCode(): string | null {
    return this._location.fullCode;
  }

  private ownCode(): TreeNodeCode {
    if (this._code === null) {
      throw new Error(
        `Product ${this.id.asString()} has not been carried over into the product tree yet`,
      );
    }
    return this._code;
  }

  private assertSitsAtEndOf(location: TreePath): void {
    if (!Product.sameFolder(location.folderId(), this._location.folderId)) {
      throw new Error(
        `Product ${this.id.asString()} does not sit in the folder that path leads to`,
      );
    }
  }

  private static locationAt(
    location: TreePath,
    name: ProductName,
    code: TreeNodeCode,
    naming: ProductNaming,
  ): StoredProductLocation & { readonly fullCode: string } {
    return {
      folderId: location.folderId(),
      fullName: naming.fullNameOf(location, name),
      fullCode: location.fullCodeOf(code.asString()),
    };
  }

  private static sameFolder(
    left: Identity | null,
    right: Identity | null,
  ): boolean {
    return left === null || right === null
      ? left === right
      : left.equals(right);
  }
}
