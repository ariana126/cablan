import { DomainEvent, EntityNotFound, Identity } from '@framework/domain';
import { ProductFamily } from '@products/domain/product-family.aggregate';
import { ProductFamilyRepository } from '@products/domain/service/product-family.repository';

// A hand-written fake, like `InMemoryProductRepository`.
export class InMemoryProductFamilyRepository extends ProductFamilyRepository {
  private readonly byId = new Map<string, ProductFamily>();
  /** Every event a save or delete released, in order. */
  readonly savedEvents: DomainEvent[] = [];

  find(id: Identity): Promise<ProductFamily | null> {
    return Promise.resolve(this.byId.get(id.asString()) ?? null);
  }

  async get(id: Identity): Promise<ProductFamily> {
    const entity = await this.find(id);
    if (!entity) {
      throw EntityNotFound.withId(id);
    }
    return entity;
  }

  save(entity: ProductFamily): Promise<void> {
    this.byId.set(entity.id.asString(), entity);
    this.savedEvents.push(...entity.releaseEvents());
    return Promise.resolve();
  }

  delete(entity: ProductFamily): Promise<void> {
    this.byId.delete(entity.id.asString());
    this.savedEvents.push(...entity.releaseEvents());
    return Promise.resolve();
  }

  list(): Promise<ProductFamily[]> {
    return Promise.resolve(this.all());
  }

  findByName(name: string): Promise<ProductFamily | null> {
    return Promise.resolve(
      this.all().find(
        (entity) => entity.definition().name().asString() === name,
      ) ?? null,
    );
  }

  /** Every one stored, for a spec to look one up by name. */
  all(): ProductFamily[] {
    return [...this.byId.values()];
  }

  /** Stores one as it is, its events dropped — a precondition. */
  seed(entity: ProductFamily): ProductFamily {
    this.byId.set(entity.id.asString(), entity);
    entity.releaseEvents();
    return entity;
  }
}
