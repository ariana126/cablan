import { AggregateRoot, Identity } from '@framework/domain';

import { ProductFolderDeleted } from './events/product-folder-deleted.event';
import { ProductFolderEdited } from './events/product-folder-edited.event';
import { ProductFolderMoved } from './events/product-folder-moved.event';
import { ProductFolderRegistered } from './events/product-folder-registered.event';
import { ProductFolderMoveIntoItself } from './exceptions/product-folder-move-into-itself.exception';
import { TreeNodeCode } from './value/tree-node-code.vo';
import { TreeNodeName } from './value/tree-node-name.vo';
import { TreePath, TreeSegment } from './value/tree-path.vo';

/**
 * A folder of the product tree: a name and a code, under another folder or
 * at the root. Folders and products below one parent share a namespace — a
 * rule spanning two aggregates, so it is `ProductTreePlacement`'s, checked by
 * the handlers under the parent's lock, not this aggregate's. Its full name
 * and code are not stored: they follow from its path.
 */
export class ProductFolder extends AggregateRoot {
  private constructor(
    id: Identity,
    private _parentId: Identity | null,
    private _name: TreeNodeName,
    private _code: TreeNodeCode,
  ) {
    super(id);
  }

  /** A new folder at the end of `location` — the root when it leads nowhere. */
  public static register(
    location: TreePath,
    name: TreeNodeName,
    code: TreeNodeCode,
  ): ProductFolder {
    const folder = new ProductFolder(
      Identity.new(),
      location.folderId(),
      name,
      code,
    );
    folder.recordThat(
      new ProductFolderRegistered(
        folder.id.asString(),
        location.folderId()?.asString() ?? null,
        name.asString(),
        code.asString(),
        location.fullNameOf(name.asString()),
        location.fullCodeOf(code.asString()),
      ),
    );
    return folder;
  }

  /** Rehydrates a folder from storage; records no event. */
  public static fromPersistence(
    id: Identity,
    parentId: Identity | null,
    name: TreeNodeName,
    code: TreeNodeCode,
  ): ProductFolder {
    return new ProductFolder(id, parentId, name, code);
  }

  /** Gives the folder a new name and code; the same ones are no change. */
  public edit(name: TreeNodeName, code: TreeNodeCode): void {
    if (name.equals(this._name) && code.equals(this._code)) {
      return;
    }
    const previousName = this._name;
    const previousCode = this._code;
    this._name = name;
    this._code = code;
    this.recordThat(
      new ProductFolderEdited(
        this.id.asString(),
        previousName.asString(),
        name.asString(),
        previousCode.asString(),
        code.asString(),
      ),
    );
  }

  /**
   * Moves the folder, with everything below it, to the end of `destination`,
   * where its code is `code` (issue #148: its new parent gives it one).
   * `origin` is the path to its current parent, for the record. Refused as
   * `ProductFolderMoveIntoItself` when the destination is the folder itself
   * or passes through it; the parent it already has is no change, its code
   * kept.
   */
  public moveTo(
    destination: TreePath,
    origin: TreePath,
    code: TreeNodeCode,
  ): void {
    this.assertCanMoveTo(destination);
    if (!ProductFolder.sameParent(origin.folderId(), this._parentId)) {
      throw new Error(
        `The origin given for moving folder ${this.id.asString()} is not its parent`,
      );
    }
    const newParentId = destination.folderId();
    if (!this.wouldMoveTo(newParentId)) {
      return;
    }
    const previousParentId = this._parentId;
    const previousCode = this._code;
    this._parentId = newParentId;
    this._code = code;
    this.recordThat(
      new ProductFolderMoved(
        this.id.asString(),
        previousParentId?.asString() ?? null,
        newParentId?.asString() ?? null,
        origin.fullName(),
        destination.fullName(),
        previousCode.asString(),
        code.asString(),
      ),
    );
  }

  /** Whether `parentId` (`null` for the root) is another parent than its own. */
  public wouldMoveTo(parentId: Identity | null): boolean {
    return !ProductFolder.sameParent(parentId, this._parentId);
  }

  /**
   * Refuses, as `ProductFolderMoveIntoItself`, a destination that is the
   * folder itself or passes through it — a move there would make a cycle.
   */
  public assertCanMoveTo(destination: TreePath): void {
    if (destination.passesThrough(this.id)) {
      throw ProductFolderMoveIntoItself.of(this.id.asString());
    }
  }

  /**
   * Records the deletion, `location` being the path to its parent (the
   * root's for a folder at the root); the repository removes the row.
   */
  public delete(location: TreePath): void {
    if (!ProductFolder.sameParent(location.folderId(), this._parentId)) {
      throw new Error(
        `The location given for deleting folder ${this.id.asString()} is not its parent's`,
      );
    }
    this.recordThat(
      new ProductFolderDeleted(
        this.id.asString(),
        this._parentId?.asString() ?? null,
        this._name.asString(),
        this._code.asString(),
        location.fullNameOf(this._name.asString()),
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

  private static sameParent(
    left: Identity | null,
    right: Identity | null,
  ): boolean {
    return left === null || right === null
      ? left === right
      : left.equals(right);
  }
}
