import { DomainEvent, EntityNotFound, Identity } from '@framework/domain';
import { ProductFolder } from '@products/domain/product-folder.aggregate';
import { ProductFolderRepository } from '@products/domain/service/product-folder.repository';
import { TreeNodeCode } from '@products/domain/value/tree-node-code.vo';
import { TreeNodeName } from '@products/domain/value/tree-node-name.vo';
import { TreePath, TreeSegment } from '@products/domain/value/tree-path.vo';

// A hand-written fake, like `InMemoryProductRepository`: the tree is walked
// in memory, which is what the Prisma repository does with its queries.
export class InMemoryProductFolderRepository extends ProductFolderRepository {
  private readonly foldersById = new Map<string, ProductFolder>();
  /** Every event a save or delete released, in order. */
  readonly savedEvents: DomainEvent[] = [];

  find(id: Identity): Promise<ProductFolder | null> {
    return Promise.resolve(this.foldersById.get(id.asString()) ?? null);
  }

  async get(id: Identity): Promise<ProductFolder> {
    const folder = await this.find(id);
    if (!folder) {
      throw EntityNotFound.withId(id);
    }
    return folder;
  }

  save(entity: ProductFolder): Promise<void> {
    this.foldersById.set(entity.id.asString(), entity);
    this.savedEvents.push(...entity.releaseEvents());
    return Promise.resolve();
  }

  delete(folder: ProductFolder): Promise<void> {
    if (this.childrenOfSync(folder.id).length > 0) {
      // What the self-referencing foreign key refuses.
      throw new Error(`Folder ${folder.id.asString()} still has subfolders`);
    }
    this.foldersById.delete(folder.id.asString());
    this.savedEvents.push(...folder.releaseEvents());
    return Promise.resolve();
  }

  list(): Promise<ProductFolder[]> {
    return Promise.resolve([...this.foldersById.values()]);
  }

  childrenOf(parentId: Identity | null): Promise<ProductFolder[]> {
    return Promise.resolve(this.childrenOfSync(parentId));
  }

  pathTo(folderId: Identity): Promise<TreePath> {
    return Promise.resolve(this.pathToSync(folderId));
  }

  subtreeOf(folderId: Identity): Promise<ProductFolder[]> {
    const top = this.foldersById.get(folderId.asString());
    if (top === undefined) {
      return Promise.resolve([]);
    }
    const topDown: ProductFolder[] = [top];
    for (let index = 0; index < topDown.length; index++) {
      topDown.push(...this.childrenOfSync(topDown[index].id));
    }
    return Promise.resolve(topDown.toReversed());
  }

  /** Stores a folder as it is, its events dropped — a precondition. */
  seed(folder: ProductFolder): ProductFolder {
    this.foldersById.set(folder.id.asString(), folder);
    folder.releaseEvents();
    return folder;
  }

  /** Seeds a folder named `name`, coded `code`, under `parent` (the root for `null`). */
  seedUnder(
    parent: ProductFolder | null,
    name: string,
    code: string,
  ): ProductFolder {
    return this.seed(
      ProductFolder.register(
        this.locationIn(parent),
        TreeNodeName.fromString(name),
        TreeNodeCode.fromString(code),
      ),
    );
  }

  /** Where a node placed in `folder` sits — the root for `null`. */
  locationIn(folder: ProductFolder | null): TreePath {
    return folder === null ? TreePath.root() : this.pathToSync(folder.id);
  }

  private childrenOfSync(parentId: Identity | null): ProductFolder[] {
    return [...this.foldersById.values()].filter((folder) => {
      const parent = folder.parentId();
      return parentId === null ? parent === null : parent?.equals(parentId);
    });
  }

  private pathToSync(folderId: Identity): TreePath {
    const segments: TreeSegment[] = [];
    let current = this.foldersById.get(folderId.asString());
    while (current !== undefined) {
      segments.unshift(current.asSegment());
      const parentId = current.parentId();
      current =
        parentId === null
          ? undefined
          : this.foldersById.get(parentId.asString());
    }
    return TreePath.of(segments);
  }
}
