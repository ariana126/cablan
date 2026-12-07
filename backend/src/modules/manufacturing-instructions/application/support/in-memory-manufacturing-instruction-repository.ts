import { ImmediateUnitOfWork } from '@framework/application/support/immediate-unit-of-work';
import { DomainEvent, EntityNotFound, Identity } from '@framework/domain';
import { ManufacturingInstruction } from '@manufacturing-instructions/domain/manufacturing-instruction.aggregate';
import { ManufacturingInstructionRepository } from '@manufacturing-instructions/domain/service/manufacturing-instruction.repository';
import { MiCode } from '@manufacturing-instructions/domain/value/mi-code.vo';

/** A stored MI with the instants a database would stamp on it. */
export interface StoredManufacturingInstruction {
  readonly manufacturingInstruction: ManufacturingInstruction;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

// A hand-written fake: an in-process collaborator from a handler's point of
// view. Stamps `createdAt`/`updatedAt` from `now`, as the Prisma repository
// does from the `Clock`.
export class InMemoryManufacturingInstructionRepository extends ManufacturingInstructionRepository {
  private readonly stored = new Map<string, StoredManufacturingInstruction>();
  private readonly releasedEvents: DomainEvent[] = [];
  /** The ids `getLocked` was asked for, in order. */
  readonly locked: string[] = [];

  constructor(
    private readonly now: () => Date = () => new Date(0),
    private readonly unitOfWork?: ImmediateUnitOfWork,
  ) {
    super();
  }

  find(id: Identity): Promise<ManufacturingInstruction | null> {
    return Promise.resolve(
      this.stored.get(id.asString())?.manufacturingInstruction ?? null,
    );
  }

  async get(id: Identity): Promise<ManufacturingInstruction> {
    const mi = await this.find(id);
    if (!mi) {
      throw EntityNotFound.withId(id);
    }
    return mi;
  }

  /** Refused outside the unit of work it was given, where it would hold nothing. */
  getLocked(id: Identity): Promise<ManufacturingInstruction> {
    if (this.unitOfWork !== undefined && !this.unitOfWork.isOpen()) {
      throw new Error('An MI locked outside a unit of work');
    }
    this.locked.push(id.asString());
    return this.get(id);
  }

  findByMiCode(miCode: MiCode): Promise<ManufacturingInstruction | null> {
    return Promise.resolve(
      [...this.stored.values()]
        .map((each) => each.manufacturingInstruction)
        .find((mi) => mi.miCode().equals(miCode)) ?? null,
    );
  }

  save(mi: ManufacturingInstruction): Promise<void> {
    const previous = this.stored.get(mi.id.asString());
    const now = this.now();
    this.stored.set(mi.id.asString(), {
      manufacturingInstruction: mi,
      createdAt: previous?.createdAt ?? now,
      updatedAt: now,
    });
    this.releasedEvents.push(...mi.releaseEvents());
    return Promise.resolve();
  }

  delete(mi: ManufacturingInstruction): Promise<void> {
    this.stored.delete(mi.id.asString());
    this.releasedEvents.push(...mi.releaseEvents());
    return Promise.resolve();
  }

  seed(mi: ManufacturingInstruction): ManufacturingInstruction {
    void this.save(mi);
    this.releasedEvents.length = 0;
    return mi;
  }

  all(): StoredManufacturingInstruction[] {
    return [...this.stored.values()];
  }

  /** The events every `save()`/`delete()` released, in order. */
  dispatchedEvents(): DomainEvent[] {
    return [...this.releasedEvents];
  }
}
