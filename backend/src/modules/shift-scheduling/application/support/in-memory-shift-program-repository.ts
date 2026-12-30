import { DomainEvent, EntityNotFound, Identity } from '@framework/domain';
import { ShiftProgramRepository } from '@shift-scheduling/domain/service/shift-program.repository';
import { ShiftProgram } from '@shift-scheduling/domain/shift-program.aggregate';

// A hand-written fake, not a mock. `savedEvents` keeps what each write
// released, so a spec can assert the fact a command recorded.
export class InMemoryShiftProgramRepository extends ShiftProgramRepository {
  private readonly byId = new Map<string, ShiftProgram>();
  readonly savedEvents: DomainEvent[] = [];

  constructor(...seeds: readonly ShiftProgram[]) {
    super();
    for (const seed of seeds) {
      seed.releaseEvents();
      this.byId.set(seed.id.asString(), seed);
    }
  }

  find(id: Identity): Promise<ShiftProgram | null> {
    return Promise.resolve(this.byId.get(id.asString()) ?? null);
  }

  async get(id: Identity): Promise<ShiftProgram> {
    const found = await this.find(id);
    if (!found) throw EntityNotFound.withId(id);
    return found;
  }

  save(entity: ShiftProgram): Promise<void> {
    this.byId.set(entity.id.asString(), entity);
    this.savedEvents.push(...entity.releaseEvents());
    return Promise.resolve();
  }

  // A `Map` keeps a key's place when it is set again, so an edit keeps the
  // order of definition, as the port asks.
  list(): Promise<ShiftProgram[]> {
    return Promise.resolve([...this.byId.values()]);
  }

  delete(program: ShiftProgram): Promise<void> {
    this.byId.delete(program.id.asString());
    this.savedEvents.push(...program.releaseEvents());
    return Promise.resolve();
  }
}
