import { DomainEvent, EntityNotFound, Identity } from '@framework/domain';
import { Product } from '@products/domain/product.aggregate';
import { ProductRepository } from '@products/domain/service/product.repository';

// A hand-written fake, not a mock: `ProductRepository` is an in-process
// collaborator from a handler's point of view, so tests use a real (if
// simplified) implementation rather than asserting on calls made to it.
export class InMemoryProductRepository extends ProductRepository {
  private readonly productsById = new Map<string, Product>();
  /** Every event a save or delete released, in order — what the write dispatched. */
  readonly savedEvents: DomainEvent[] = [];

  find(id: Identity): Promise<Product | null> {
    return Promise.resolve(this.productsById.get(id.asString()) ?? null);
  }

  async get(id: Identity): Promise<Product> {
    const product = await this.find(id);
    if (!product) {
      throw EntityNotFound.withId(id);
    }
    return product;
  }

  /** Every product saved, in order — whether or not it released an event. */
  readonly saved: Identity[] = [];

  save(entity: Product): Promise<void> {
    this.saved.push(entity.id);
    this.productsById.set(entity.id.asString(), entity);
    this.savedEvents.push(...entity.releaseEvents());
    return Promise.resolve();
  }

  delete(product: Product): Promise<void> {
    this.productsById.delete(product.id.asString());
    this.savedEvents.push(...product.releaseEvents());
    return Promise.resolve();
  }

  list(): Promise<Product[]> {
    return Promise.resolve([...this.productsById.values()]);
  }

  inFolder(folderId: Identity | null): Promise<Product[]> {
    return Promise.resolve(
      [...this.productsById.values()].filter((product) => {
        const folder = product.folderId();
        return folderId === null ? folder === null : folder?.equals(folderId);
      }),
    );
  }

  inFolders(folderIds: readonly Identity[]): Promise<Product[]> {
    return Promise.resolve(
      [...this.productsById.values()].filter((product) => {
        const folder = product.folderId();
        return folder !== null && folderIds.some((id) => id.equals(folder));
      }),
    );
  }

  findByFullName(fullName: string): Promise<Product | null> {
    return Promise.resolve(
      [...this.productsById.values()].find(
        (product) => product.fullName().asString() === fullName,
      ) ?? null,
    );
  }

  withFullNames(fullNames: readonly string[]): Promise<Product[]> {
    return Promise.resolve(
      [...this.productsById.values()].filter((product) =>
        fullNames.includes(product.fullName().asString()),
      ),
    );
  }

  inFamilies(familyIds: readonly Identity[]): Promise<Product[]> {
    return Promise.resolve(
      [...this.productsById.values()].filter((product) => {
        const family = product.classification()?.familyId();
        return (
          family !== undefined && familyIds.some((id) => id.equals(family))
        );
      }),
    );
  }

  countByFamily(): Promise<ReadonlyMap<string, number>> {
    const counts = new Map<string, number>();
    for (const product of this.productsById.values()) {
      const family = product.classification()?.familyId().asString();
      if (family !== undefined) {
        counts.set(family, (counts.get(family) ?? 0) + 1);
      }
    }
    return Promise.resolve(counts);
  }

  /** Every product locked against snapshots, in order (`lockForEdit`). */
  readonly lockedForEdit: Identity[] = [];
  /** Every product locked against edits, in order (`lockForSnapshot`). */
  readonly lockedForSnapshot: Identity[] = [];

  lockForEdit(productIds: readonly Identity[]): Promise<void> {
    this.lockedForEdit.push(...productIds);
    return Promise.resolve();
  }

  lockForSnapshot(productId: Identity): Promise<void> {
    this.lockedForSnapshot.push(productId);
    return Promise.resolve();
  }

  seed(product: Product): Product {
    this.productsById.set(product.id.asString(), product);
    product.releaseEvents();
    return product;
  }
}
