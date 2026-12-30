import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { MatIcon } from '@angular/material/icon';

import { NavigationEntry } from '../../core/identity/navigation';
import { Icon, IconName } from '../icon/icon';

/** Categories by `id`. A new category in `navigation.ts` needs a line here. */
const CATEGORY_ICONS: Readonly<Record<string, IconName>> = {
  planning: 'clipboard',
  'quality-control': 'quality-control',
  reports: 'bar-chart',
  technical: 'wrench',
  // «فنی»'s «گزارشات» (issue #108): the same folder as quality control's, so the same glyph.
  'technical-reports': 'bar-chart',
  finance: 'wallet',
  'master-data': 'database',
  'system-administration': 'shield',
};

/** Pages by route `path`. A new page in `navigation.ts` needs a line here. */
const PAGE_ICONS: Readonly<Record<string, IconName>> = {
  orders: 'receipt',
  boms: 'scale',
  'standard-boms': 'verified',
  'boms/dashboard': 'dashboard',
  'pm-dashboard': 'pie-chart',
  'pm-plans': 'calendar-days',
  'pm-schedule/daily': 'checklist',
  'pm-schedule/overview': 'calendar',
  'manufacturing-instructions': 'recipe',
  products: 'package',
  // Product classification (issue #149): the families' tree.
  'product-classification': 'hierarchy',
  components: 'layers',
  materials: 'flask',
  equipment: 'cog',
  'maintenance-activities': 'hammer',
  // Production QC (issue #119).
  'qc-activities': 'list-check',
  'qc-equipment': 'folder-check',
  'qc-inspection': 'qr-code',
  'qc-executions': 'history',
  // Finance area 0 (ADR 0012).
  'finance/proformas': 'invoice',
  // Area 3b: an invoice with instalments of its own.
  'finance/invoices': 'instalments',
  // Area 6: the sales cash plan.
  'finance/sales-plan': 'cash-plan',
  // Area 4: a customer's account — a card naming the person, its lines beside them.
  'finance/customer-accounts': 'account',
  // Area 8: what to follow up, and the cheques received.
  'finance/follow-ups': 'follow-up',
  'finance/cheques': 'cheque',
  'finance/receipt-triage': 'triage',
  'audit-log': 'activity',
  'shift-programs': 'clock',
  users: 'users',
};

/** What an entry the tables above do not know gets: a plain document. */
const FALLBACK: IconName = 'document';

/**
 * The icon for a navigation entry — a category or a page. One table, so the drawer and the home
 * page always show the same glyph for the same place. `navigation-icon.spec.ts` fails when
 * an entry of `NAVIGATION` falls through to the fallback.
 */
export function navigationIconFor(entry: NavigationEntry): IconName {
  return entry.kind === 'page' ? pageIconFor(entry.path) : categoryIconFor(entry.id);
}

/** The icon of the page at this route path — what the home page's shortcuts show. */
export function pageIconFor(path: string): IconName {
  return PAGE_ICONS[path] ?? FALLBACK;
}

/** The icon of the category with this id — what the home page's group headings show. */
export function categoryIconFor(id: string): IconName {
  return CATEGORY_ICONS[id] ?? FALLBACK;
}

/**
 * A navigation entry's line icon, for the drawer (as a list item's `matListItemIcon`). Decoration: the label beside it carries the meaning.
 */
@Component({
  selector: 'app-navigation-icon',
  imports: [Icon, MatIcon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'navigation-icon' },
  template: `<mat-icon [appIcon]="icon()" />`,
})
export class NavigationIcon {
  readonly entry = input.required<NavigationEntry>();

  protected readonly icon = computed(() => navigationIconFor(this.entry()));
}
