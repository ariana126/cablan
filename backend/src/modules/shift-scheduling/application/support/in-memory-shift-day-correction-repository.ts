import { DomainEvent, EntityNotFound, Identity } from '@framework/domain';
import { ShiftDayCorrectionRepository } from '@shift-scheduling/domain/service/shift-day-correction.repository';
import { ShiftDayCorrection } from '@shift-scheduling/domain/shift-day-correction.aggregate';

// A hand-written fake, not a mock. `savedEvents` keeps what each write
// released, so a spec can assert the fact a command recorded.
export class InMemoryShiftDayCorrectionRepository extends ShiftDayCorrectionRepository {
  private readonly byId = new Map<string, ShiftDayCorrection>();
  readonly savedEvents: DomainEvent[] = [];

  constructor(...seeds: readonly ShiftDayCorrection[]) {
    super();
    for (const seed of seeds) {
      seed.releaseEvents();
      this.byId.set(seed.id.asString(), seed);
    }
  }

  find(id: Identity): Promise<ShiftDayCorrection | null> {
    return Promise.resolve(this.byId.get(id.asString()) ?? null);
  }

  async get(id: Identity): Promise<ShiftDayCorrection> {
    const found = await this.find(id);
    if (!found) throw EntityNotFound.withId(id);
    return found;
  }

  save(entity: ShiftDayCorrection): Promise<void> {
    this.byId.set(entity.id.asString(), entity);
    this.savedEvents.push(...entity.releaseEvents());
    return Promise.resolve();
  }

  list(): Promise<ShiftDayCorrection[]> {
    return Promise.resolve([...this.byId.values()]);
  }

  findByDayStart(dayStartsAt: Date): Promise<ShiftDayCorrection | null> {
    const found = [...this.byId.values()].find(
      (correction) =>
        correction.dayStartsAt().getTime() === dayStartsAt.getTime(),
    );
    return Promise.resolve(found ?? null);
  }
}
