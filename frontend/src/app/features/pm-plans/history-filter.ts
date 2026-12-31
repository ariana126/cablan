import { ActivitySpecialty } from '../../core/i18n/specialty-labels';
import { matchesSearch } from '../../core/i18n/search-normalizer';
import {
  AppMaintenanceHistoryCriteria,
  AppMaintenanceHistoryEntry,
} from '../../core/maintenance/equipment-gateway';
import { AppTimeFilter, inclusiveTimeCriteria } from '../../ui/time-filter-dialog/time-filter';

/**
 * «سابقه PM»'s name search and «تخصص» (issue #112), applied in the browser over the history the
 * section read — to work done and missed due dates alike. `''` specialty is «همه». The time is not
 * filtered here: «بازه زمانی» goes to the API (`historyTimeFilter`), which alone knows that work is
 * placed by when it was done and a missed occurrence by its due date.
 */
export interface HistoryFilter {
  readonly query: string;
  readonly specialty: ActivitySpecialty | '';
}

export const NO_HISTORY_FILTER: HistoryFilter = { query: '', specialty: '' };

/** The entries that match both filters, in the order given. */
export const filterHistory = (
  entries: readonly AppMaintenanceHistoryEntry[],
  filter: HistoryFilter,
): AppMaintenanceHistoryEntry[] =>
  entries.filter(
    (entry) =>
      matchesSearch(entry.activityName, filter.query) &&
      (filter.specialty === '' || entry.activitySpecialty === filter.specialty),
  );

/** The furthest instants a date field offers, on the viewer's clock. */
const earliest = (): string => new Date(2000, 0, 1).toISOString();
const latest = (): string => new Date(2100, 11, 31, 23, 59, 59, 999).toISOString();

/**
 * «بازه زمانی» as the history's read takes it. Its `to` is inclusive, and it takes both bounds or
 * neither, so an open end is closed at the furthest instant a date field offers.
 */
export function historyTimeFilter(
  filter: AppTimeFilter | undefined,
): AppMaintenanceHistoryCriteria | undefined {
  switch (filter?.kind) {
    case 'shifts':
      return { shifts: filter.shifts };
    case 'range': {
      const { from = earliest(), to = latest() } = inclusiveTimeCriteria(filter);
      return { from, to };
    }
    case undefined:
      return undefined;
  }
}
