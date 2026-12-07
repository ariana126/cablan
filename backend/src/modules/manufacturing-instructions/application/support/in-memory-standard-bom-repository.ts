import { DomainEvent, EntityNotFound, Identity } from '@framework/domain';
import { StandardBomRepository } from '@manufacturing-instructions/domain/service/standard-bom.repository';
import { StandardBom } from '@manufacturing-instructions/domain/standard-bom.aggregate';
import { StandardBomRegistrationEntry } from '@manufacturing-instructions/domain/value/standard-bom-registration-order';

// A hand-written fake: an in-process collaborator from a handler's point of
// view. A standard BOM saved for the first time is stamped with `now()` and
// the next registration sequence, as the Prisma repository stamps it.
export class InMemoryStandardBomRepository extends StandardBomRepository {
  private readonly standardBomsById = new Map<string, StandardBom>();
  private readonly registrations = new Map<
    string,
    StandardBomRegistrationEntry
  >();
  private readonly releasedEvents: DomainEvent[] = [];
  private sequence = 0;

  constructor(private readonly now: () => Date = () => new Date(0)) {
    super();
  }

  find(id: Identity): Promise<StandardBom | null> {
    return Promise.resolve(this.standardBomsById.get(id.asString()) ?? null);
  }

  async get(id: Identity): Promise<StandardBom> {
    const standardBom = await this.find(id);
    if (!standardBom) {
      throw EntityNotFound.withId(id);
    }
    return standardBom;
  }

  registrationsOf(
    manufacturingInstructionId: Identity,
  ): Promise<StandardBomRegistrationEntry[]> {
    const standardBoms = [...this.standardBomsById.values()].filter(
      (standardBom) =>
        standardBom
          .manufacturingInstructionId()
          .equals(manufacturingInstructionId),
    );
    return Promise.resolve(
      standardBoms.map(
        (standardBom) =>
          this.registrations.get(
            standardBom.id.asString(),
          ) as StandardBomRegistrationEntry,
      ),
    );
  }

  /** When `id` was registered. */
  registrationOf(id: string): StandardBomRegistrationEntry {
    const registration = this.registrations.get(id);
    if (registration === undefined) {
      throw new Error(`Standard BOM ${id} was never saved`);
    }
    return registration;
  }

  save(standardBom: StandardBom): Promise<void> {
    const id = standardBom.id.asString();
    if (!this.registrations.has(id)) {
      this.sequence += 1;
      this.registrations.set(id, {
        standardBomId: id,
        registeredAt: this.now(),
        sequence: this.sequence,
      });
    }
    this.standardBomsById.set(id, standardBom);
    this.releasedEvents.push(...standardBom.releaseEvents());
    return Promise.resolve();
  }

  delete(standardBom: StandardBom): Promise<void> {
    this.standardBomsById.delete(standardBom.id.asString());
    this.registrations.delete(standardBom.id.asString());
    this.releasedEvents.push(...standardBom.releaseEvents());
    return Promise.resolve();
  }

  seed(standardBom: StandardBom): StandardBom {
    void this.save(standardBom);
    this.releasedEvents.length = 0;
    return standardBom;
  }

  all(): StandardBom[] {
    return [...this.standardBomsById.values()];
  }

  dispatchedEvents(): DomainEvent[] {
    return [...this.releasedEvents];
  }
}
