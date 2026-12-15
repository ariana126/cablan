import { AggregateRoot, Identity } from '@framework/domain';

import { ProductFolderEdited } from './events/product-folder-edited.event';
import { TreeNodeCode } from './value/tree-node-code.vo';
import { TreeNodeName } from './value/tree-node-name.vo';
import { TreeSegment } from './value/tree-path.vo';

/**
 * A folder of the product tree: a family, or the value chosen for one of its
 * attributes, holding the products of that branch. The system makes it for
 * the first of them and removes it with the last, and its name is always the
 * family's or value's — none of which is anybody's edit, so none is recorded.
 * Only its code is a person's to change. Codes are unique among the folders
 * and products of one parent, a rule spanning aggregates
 * (`ProductTreePlacement`).
 */
export class ProductFolder extends AggregateRoot {
  private constructor(
    id: Identity,
    private readonly _parentId: Identity | null,
    private _name: TreeNodeName,
    private _code: TreeNodeCode,
  ) {
    super(id);
  }

  /** A folder the system makes, under `parentId` or at the root (`null`). */
  public static make(
    parentId: Identity | null,
    name: TreeNodeName,
    code: TreeNodeCode,
  ): ProductFolder {
    return new ProductFolder(Identity.new(), parentId, name, code);
  }

  /** Rehydrates a folder from storage. */
  public static fromPersistence(
    id: Identity,
    parentId: Identity | null,
    name: TreeNodeName,
    code: TreeNodeCode,
  ): ProductFolder {
    return new ProductFolder(id, parentId, name, code);
  }

  /** Follows its family's or value's name. */
  public rename(name: TreeNodeName): void {
    this._name = name;
  }

  /** Gives the folder another code; its own again is no change. */
  public recode(code: TreeNodeCode): void {
    const previousCode = this._code;
    if (code.equals(previousCode)) {
      return;
    }
    this._code = code;
    this.recordThat(
      new ProductFolderEdited(
        this.id.asString(),
        previousCode.asString(),
        code.asString(),
      ),
    );
  }

  public parentId(): Identity | null {
    return this._parentId;
  }

  public name(): TreeNodeName {
    return this._name;
  }

  public code(): TreeNodeCode {
    return this._code;
  }

  /** The folder as a segment of the paths through it. */
  public asSegment(): TreeSegment {
    return {
      id: this.id.asString(),
      name: this._name.asString(),
      code: this._code.asString(),
    };
  }
}
