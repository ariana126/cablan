import { QcExecutionFilter } from '@maintenance/application/service/qc-execution-filter';

import { MaintenanceWorld } from './maintenance-world';

const at = (time: string) => new Date(`2026-09-23T${time}:00.000Z`);

const WINDOWS = [
  { start: at('06:00'), end: at('08:00') },
  { start: at('10:00'), end: at('12:00') },
];

const NO_FILTER = {
  from: null,
  to: null,
  equipmentId: null,
  activityId: null,
  performedById: null,
  trackingNumber: null,
  windows: null,
};

function makeSut() {
  const world = new MaintenanceWorld('2026-09-23');
  const extruder = world.equipment('اکسترودر 1');
  const dimensional = world.qcActivity('بازرسی ابعادی');
  const ids = ['05:00', '06:00', '08:00', '11:00', '12:00'].map((time) =>
    world.qcRecorded(extruder, dimensional, at(time)).id.asString(),
  );
  return { sut: world.qcExecutionReader, ids };
}

describe('InMemoryQcExecutionReader windows', () => {
  it.each(['matching', 'visitRecords'] as const)(
    '%s admits what lies in one of the windows, each end excluded',
    async (read) => {
      const { sut, ids } = makeSut();

      const found = await sut[read](
        QcExecutionFilter.of({ ...NO_FILTER, windows: WINDOWS }),
      );

      expect(found.map((each) => each.id)).toEqual([ids[1], ids[3]]);
    },
  );

  it.each(['matching', 'visitRecords'] as const)(
    '%s admits nothing for no window at all',
    async (read) => {
      const { sut } = makeSut();

      const found = await sut[read](
        QcExecutionFilter.of({ ...NO_FILTER, windows: [] }),
      );

      expect(found).toEqual([]);
    },
  );

  it.each(['matching', 'visitRecords'] as const)(
    '%s admits everything without a window filter',
    async (read) => {
      const { sut, ids } = makeSut();

      const found = await sut[read](QcExecutionFilter.of(NO_FILTER));

      expect(found.map((each) => each.id)).toEqual(ids);
    },
  );
});
