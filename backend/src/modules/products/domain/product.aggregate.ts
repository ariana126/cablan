import { AggregateRoot, Identity } from '@framework/domain';

import { ProductClassified } from './events/product-classified.event';
import { ProductDeleted } from './events/product-deleted.event';
import { ProductFullNameChanged } from './events/product-full-name-changed.event';
import { ProductRegistered } from './events/product-registered.event';
import { ProductRenamed } from './events/product-renamed.event';
import { TemporaryProductRegistered } from './events/temporary-product-registered.event';
import {
  ChosenValue,
  ProductClassification,
} from './value/product-classification.vo';
import { ProductFullName } from './value/product-full-name.vo';
import { TemporaryProductName } from './value/temporary-product-name.vo';
import { TreeNodeCode } from './value/tree-node-code.vo';
import { TreePath } from './value/tree-path.vo';

/**
 * Where a product sits in the product tree: its folder (`null` for the root)
 * and the full code stored for it — stored, not computed at read time, since
 * other modules snapshot it.
 */
export interface ProductLocation {
  readonly folderId: Identity | null;
  /** `null` only for a product not yet carried over (see `code()`). */
  readonly fullCode: string | null;
}

/**
 * A product: what it is (`ProductClassification`), what it is called
 * (`ProductFullName`) and its code. Its folder is that of its values, so it is
 * never moved by hand. Whether its family allows its values, and what its
 * automatic name is, are the family's to say (`ProductFamilyDefinition`);
 * whether its full name and code are free, the handlers', under the locks.
 */
export class Product extends AggregateRoot {
  private constructor(
    id: Identity,
    private _fullName: ProductFullName,
    private _code: TreeNodeCode | null,
    private _location: ProductLocation,
    private _classification: ProductClassification | null,
  ) {
    super(id);
  }

  /** A new product, a leaf at the end of `location`. */
  public static register(
    classification: ProductClassification,
    fullName: ProductFullName,
    code: TreeNodeCode,
    location: TreePath,
  ): Product {
    const placed = Product.locationAt(location, code);
    const product = new Product(
      Identity.new(),
      fullName,
      code,
      placed,
      classification,
    );
    product.recordThat(
      new ProductRegistered(
        product.id.asString(),
        fullName.asString(),
        code.asString(),
        placed.folderId?.asString() ?? null,
        fullName.asString(),
        placed.fullCode,
      ),
    );
    return product;
  }

  /**
   * A new product known by its full name alone: at the root, without a
   * family, as the carried-over ones are (issue #152).
   */
  public static registerTemporary(
    name: TemporaryProductName,
    code: TreeNodeCode,
  ): Product {
    const fullName = name.asFullName();
    const placed = Product.locationAt(TreePath.root(), code);
    const product = new Product(Identity.new(), fullName, code, placed, null);
    product.recordThat(
      new TemporaryProductRegistered(
        product.id.asString(),
        fullName.asString(),
        code.asString(),
        null,
        fullName.asString(),
        placed.fullCode,
      ),
    );
    return product;
  }

  /** Rehydrates a product from storage; records no event. */
  public static fromPersistence(
    id: Identity,
    fullName: ProductFullName,
    code: TreeNodeCode | null,
    location: ProductLocation,
    classification: ProductClassification | null,
  ): Product {
    return new Product(id, fullName, code, { ...location }, classification);
  }

  /**
   * A person's change of its name, naming and/or code, `location` being its
   * own folder's path. Recorded as one `ProductRenamed`; no change records
   * none.
   */
  public edit(
    fullName: ProductFullName,
    code: TreeNodeCode,
    location: TreePath,
  ): void {
    this.assertSitsAtEndOf(location);
    const previousName = this._fullName;
    const previousCode = this._code?.asString() ?? '';
    this._fullName = fullName;
    this._code = code;
    this._location = Product.locationAt(location, code);
    if (!fullName.equals(previousName) || code.asString() !== previousCode) {
      this.recordThat(
        new ProductRenamed(
          this.id.asString(),
          previousName.asString(),
          fullName.asString(),
          previousCode,
          code.asString(),
          previousName.naming(),
          fullName.naming(),
        ),
      );
    }
  }

  /**
   * Takes the folder and automatic name a change above it — of its family, a
   * value, or a folder's code — now gives it, keeping its own code. A name
   * typed by hand stays. `ProductFullNameChanged` when its full name or code
   * changed with it.
   */
  public follow(location: TreePath, automaticName: string): void {
    const previousName = this._fullName.asString();
    const previousCode = this._location.fullCode ?? '';
    const next = Product.locationAt(location, this.ownCode());
    if (this._fullName.isAutomatic()) {
      this._fullName = ProductFullName.automatic(automaticName);
    }
    this._location = next;
    const fullName = this._fullName.asString();
    if (fullName !== previousName || next.fullCode !== previousCode) {
      this.recordThat(
        new ProductFullNameChanged(
          this.id.asString(),
          previousName,
          fullName,
          previousCode,
          next.fullCode,
        ),
      );
    }
  }

  /**
   * Gives a product without a family — carried over, or temporary — one, with
   * the full name, code and folder (the end of `location`) that follow.
   */
  public classify(
    classification: ProductClassification,
    fullName: ProductFullName,
    code: TreeNodeCode,
    location: TreePath,
  ): void {
    if (this._classification !== null) {
      throw new Error(`Product ${this.id.asString()} already has a family`);
    }
    const previousName = this._fullName;
    const previousCode = this._code?.asString() ?? '';
    const previousFullCode = this._location.fullCode ?? '';
    const placed = Product.locationAt(location, code);
    this._classification = classification;
    this._fullName = fullName;
    this._code = code;
    this._location = placed;
    this.recordThat(
      new ProductClassified(
        this.id.asString(),
        previousName.asString(),
        fullName.asString(),
        previousCode,
        code.asString(),
        previousFullCode,
        placed.fullCode,
        placed.folderId?.asString() ?? null,
        previousName.naming(),
        fullName.naming(),
      ),
    );
  }

  /** Takes its value of an attribute its family added. */
  public classifyBy(value: ChosenValue): void {
    if (this._classification === null) {
      throw new Error(`Product ${this.id.asString()} has no family`);
    }
    this._classification = this._classification.with(value);
  }

  /**
   * Hard delete: the handler refuses a product an MI references (issue #94),
   * so the repository's `delete()` removes the row.
   */
  public delete(): void {
    const fullName = this._fullName.asString();
    this.recordThat(
      new ProductDeleted(
        this.id.asString(),
        fullName,
        this._code?.asString() ?? null,
        fullName,
        this._location.fullCode,
      ),
    );
  }

  /** `null` for a product without a family: carried over, or temporary. */
  public classification(): ProductClassification | null {
    return this._classification;
  }

  public fullName(): ProductFullName {
    return this._fullName;
  }

  /**
   * Its own code — `null` only for a product stored before the product tree
   * and not yet carried over, which only the test stack can still create.
   */
  public code(): TreeNodeCode | null {
    return this._code;
  }

  /** The folder the product sits in — `null` for the root. */
  public folderId(): Identity | null {
    return this._location.folderId;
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
    const own = this._location.folderId?.asString();
    if (location.folderId()?.asString() !== own) {
      throw new Error(
        `Product ${this.id.asString()} does not sit in the folder that path leads to`,
      );
    }
  }

  private static locationAt(
    location: TreePath,
    code: TreeNodeCode,
  ): ProductLocation & { readonly fullCode: string } {
    return {
      folderId: location.folderId(),
      fullCode: location.fullCodeOf(code.asString()),
    };
  }
}
