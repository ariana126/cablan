import { d, notes, QuestionAdapter, Task } from '@serenity-js/core';
import { Ensure, equals } from '@serenity-js/assertions';
import { GetRequest, LastResponse, Send } from '@serenity-js/rest';
import { AuditLogShift } from '../audit-logging/view-audit-log';

/** The presets «بازه آماده», which the server resolves against its own clock. */

export type RecentShiftsPreset =
  'current' | 'previous' | 'previous-day' | 'previous-week' | 'previous-month';

const PRESET_BY_LABEL: Record<string, RecentShiftsPreset> = {
  'شیفت جاری': 'current',
  'شیفت قبلی': 'previous',
  'روز قبلی': 'previous-day',
  'هفته قبلی': 'previous-week',
  'ماه قبلی': 'previous-month',
};

export const recentShiftsPresetNamed = (label: string): RecentShiftsPreset => {
  const preset = PRESET_BY_LABEL[label];
  if (!preset) {
    throw new Error(
      `"${label}" is not a known preset (expected one of: ` +
        `${Object.keys(PRESET_BY_LABEL).join(', ')}).`,
    );
  }
  return preset;
};

interface RecentShiftsNotes {
  recentShifts: AuditLogShift[];
}

export const ResolveRecentShifts = {
  viaApi: (preset: RecentShiftsPreset): Task =>
    Task.where(
      d`#actor resolves the shifts of the preset ${preset}`,
      Send.a(GetRequest.to(`shift-calendar/recent-shifts?preset=${preset}`)),
      Ensure.that(LastResponse.status(), equals(200)),
      notes<RecentShiftsNotes>().set(
        'recentShifts',
        LastResponse.body<AuditLogShift[]>(),
      ),
    ),
};

/** What `ResolveRecentShifts` last answered the actor. */
export const TheRecentShifts = (): QuestionAdapter<AuditLogShift[]> =>
  notes<RecentShiftsNotes>().get('recentShifts');
