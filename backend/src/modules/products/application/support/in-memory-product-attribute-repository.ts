import { DomainEvent, EntityNotFound, Identity } from '@framework/domain';
import { ProductAttribute } from '@products/domain/product-attribute.aggregate';
import { ProductAttributeRepository } from '@products/domain/service/product-attribute.repository';

// A hand-written fake, like `InMemoryProductRepository`.
export class InMemoryProductAttributeRepository extends ProductAttributeRepository {
  private readonly byId = new Map<string, ProductAttribute>();
  /** Every event a save or delete released, in order. */
  readonly savedEvents: DomainEvent[] = [];

  find(id: Identity): Promise<ProductAttribute | null> {
    return Promise.resolve(this.byId.get(id.asString()) ?? null);
  }

  async get(id: Identity): Promise<ProductAttribute> {
    const entity = await this.find(id);
    if (!entity) {
      throw EntityNotFound.withId(id);
    }
    return entity;
  }

  save(entity: ProductAttribute): Promise<void> {
    this.byId.set(entity.id.asString(), entity);
    this.savedEvents.push(...entity.releaseEvents());
    return Promise.resolve();
  }

  delete(entity: ProductAttribute): Promise<void> {
    this.byId.delete(entity.id.asString());
    this.savedEvents.push(...entity.releaseEvents());
    return Promise.resolve();
  }

  list(): Promise<ProductAttribute[]> {
    return Promise.resolve(this.all());
  }

  findByName(name: string): Promise<ProductAttribute | null> {
    return Promise.resolve(
      this.all().find((entity) => entity.name().asString() === name) ?? null,
    );
  }

  /** Every one stored, for a spec to look one up by name. */
  all(): ProductAttribute[] {
    return [...this.byId.values()];
  }

  /** Stores one as it is, its events dropped — a precondition. */
  seed(entity: ProductAttribute): ProductAttribute {
    this.byId.set(entity.id.asString(), entity);
    entity.releaseEvents();
    return entity;
  }
}
