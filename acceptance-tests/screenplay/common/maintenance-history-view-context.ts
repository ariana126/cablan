import { ShiftRef } from './time-filter';

/**
 * The selection the actor last looked at an equipment's maintenance history with, in this scenario
 * — the one fact that tells the readings of «سابقه تعمیرات … به صورت زیر باشد / خالی باشد» and
 * their siblings apart. After «… را با بازه «…» تا «…» مشاهده می کند» or «… را با فیلتر شیفت های
 * «…» مشاهده می کند» they are facts about the history **of that selection**; after the plain «… را
 * مشاهده می کند», or when nobody looked at all, about the whole history.
 *
 * Set explicitly by every «… مشاهده می کند» step
 * (`step-definitions/maintenance-management/recording-maintenance-execution.steps.ts`), and reset
 * before every scenario (`step-definitions/maintenance-management/common.steps.ts`), so no scenario
 * inherits another's.
 */

/**
 * A range of days, both bounds inclusive, Jalali `YYYY/MM/DD` as the Gherkin writes them; or
 * shifts. `undefined` — the whole history.
 */
export type MaintenanceHistoryView =
  { from: string; to: string } | { shifts: ShiftRef[] } | undefined;

let current: MaintenanceHistoryView;

export const lookedAtTheMaintenanceHistoryFor = (
  view: MaintenanceHistoryView,
): void => {
  current = view;
};

export const theMaintenanceHistoryViewLookedAt = (): MaintenanceHistoryView =>
  current;
