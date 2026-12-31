import { describe, expect, it } from 'vitest';

import {
  AppMaintenanceExecution,
  AppMaintenanceHistoryEntry,
  AppMissedOccurrence,
} from '../../core/maintenance/equipment-gateway';
import { filterHistory, historyTimeFilter, NO_HISTORY_FILTER } from './history-filter';

const execution = (
  id: string,
  overrides: Partial<AppMaintenanceExecution> = {},
): AppMaintenanceExecution => ({
  kind: 'executed',
  id,
  planItemId: 'p1',
  activityName: 'تعویض روغن',
  dueDate: '2026-10-01',
  performedAt: new Date(2026, 9, 1, 10, 0).toISOString(),
  performedBy: 'مسلمی',
  status: 'on_time',
  notes: '',
  daysLate: null,
  activitySpecialty: 'mechanical',
  operatingHours: null,
  ...overrides,
});

const missed = (
  dueDate: string,
  overrides: Partial<AppMissedOccurrence> = {},
): AppMissedOccurrence => ({
  kind: 'missed',
  planItemId: 'p1',
  activityName: 'تعویض روغن',
  dueDate,
  status: 'missed',
  activitySpecialty: 'mechanical',
  ...overrides,
});

const keys = (rows: readonly AppMaintenanceHistoryEntry[]) =>
  rows.map((row) => (row.kind === 'executed' ? row.id : `missed ${row.dueDate}`));

describe('filterHistory', () => {
  const HISTORY: AppMaintenanceHistoryEntry[] = [
    execution('1'),
    execution('2', { activityName: 'بررسی تابلو برق', activitySpecialty: 'electrical' }),
    missed('2026-09-01'),
    missed('2026-09-08', { activityName: 'بررسی تابلو برق', activitySpecialty: 'electrical' }),
  ];

  it('keeps everything with no filter', () => {
    expect(keys(filterHistory(HISTORY, NO_HISTORY_FILTER))).toEqual([
      '1',
      '2',
      'missed 2026-09-01',
      'missed 2026-09-08',
    ]);
  });

  it('finds an activity by name, done or missed, Persian letter variants folded', () => {
    expect(keys(filterHistory(HISTORY, { ...NO_HISTORY_FILTER, query: 'تابلو' }))).toEqual([
      '2',
      'missed 2026-09-08',
    ]);
    expect(keys(filterHistory(HISTORY, { ...NO_HISTORY_FILTER, query: 'روغن' }))).toEqual([
      '1',
      'missed 2026-09-01',
    ]);
  });

  it('keeps one specialty, done or missed', () => {
    expect(keys(filterHistory(HISTORY, { ...NO_HISTORY_FILTER, specialty: 'electrical' }))).toEqual(
      ['2', 'missed 2026-09-08'],
    );
  });

  it('combines both filters', () => {
    expect(keys(filterHistory(HISTORY, { query: 'روغن', specialty: 'electrical' }))).toEqual([]);
  });
});

describe('historyTimeFilter', () => {
  const FROM = new Date(2026, 8, 1, 8, 0).toISOString();
  const TO = new Date(2026, 8, 30, 20, 0).toISOString();
  const TO_WHOLE = new Date(2026, 8, 30, 20, 0, 59, 999).toISOString();

  it('asks for nothing narrower without a filter', () => {
    expect(historyTimeFilter(undefined)).toBeUndefined();
  });

  it('asks for the chosen shifts, whatever preset they came from', () => {
    const shifts = [{ date: '1405/07/06', name: 'صبح' }];

    expect(historyTimeFilter({ kind: 'shifts', shifts, preset: 'previous-day' })).toEqual({
      shifts,
    });
  });

  it('takes the last minute of a free range whole', () => {
    expect(historyTimeFilter({ kind: 'range', from: FROM, to: TO })).toEqual({
      from: FROM,
      to: TO_WHOLE,
    });
  });

  // The API takes both bounds or neither; an open end is the furthest day a date field offers.
  it('closes an open end at the start of 2000 or the end of 2100', () => {
    expect(historyTimeFilter({ kind: 'range', from: FROM, to: undefined })).toEqual({
      from: FROM,
      to: new Date(2100, 11, 31, 23, 59, 59, 999).toISOString(),
    });
    expect(historyTimeFilter({ kind: 'range', from: undefined, to: TO })).toEqual({
      from: new Date(2000, 0, 1).toISOString(),
      to: TO_WHOLE,
    });
  });
});
