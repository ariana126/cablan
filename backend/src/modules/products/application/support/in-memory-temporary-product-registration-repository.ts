import { DomainEvent, EntityNotFound, Identity } from '@framework/domain';
import { TemporaryProductRegistrationRepository } from '@products/domain/service/temporary-product-registration.repository';
import { TemporaryProductRegistration } from '@products/domain/temporary-product-registration.aggregate';

// A hand-written fake, like `InMemoryProductRepository`. It keeps the stored
// values rather than the aggregate, as the table does, so what a handler
// changes and doesn't save is lost.
export class InMemoryTemporaryProductRegistrationRepository extends TemporaryProductRegistrationRepository {
  private stored: { enabled: boolean; lastNumber: number } | null = null;
  /** Every event a save released, in order. */
  readonly savedEvents: DomainEvent[] = [];

  find(id: Identity): Promise<TemporaryProductRegistration | null> {
    return Promise.resolve(
      this.stored === null || id.asString() !== TemporaryProductRegistration.ID
        ? null
        : TemporaryProductRegistration.fromPersistence(
            this.stored.enabled,
            this.stored.lastNumber,
          ),
    );
  }

  async get(id: Identity): Promise<TemporaryProductRegistration> {
    const registration = await this.find(id);
    if (registration === null) {
      throw EntityNotFound.withId(id);
    }
    return registration;
  }

  async current(): Promise<TemporaryProductRegistration> {
    const stored = await this.find(
      Identity.fromString(TemporaryProductRegistration.ID),
    );
    return stored ?? TemporaryProductRegistration.initial();
  }

  save(entity: TemporaryProductRegistration): Promise<void> {
    this.stored = {
      enabled: entity.isEnabled(),
      lastNumber: entity.lastNumber(),
    };
    this.savedEvents.push(...entity.releaseEvents());
    return Promise.resolve();
  }

  /** Switched on, `lastNumber` being the last one issued — a precondition. */
  seedEnabled(lastNumber = 0): void {
    this.stored = { enabled: true, lastNumber };
  }
}
