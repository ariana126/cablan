import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { MatIcon } from '@angular/material/icon';

import { AppProformaStatus } from '../../core/finance/proformas-gateway';
import { Icon, IconName } from '../../ui/icon/icon';
import { STATUS_LABELS } from './proforma-labels';

const ICONS: Readonly<Record<AppProformaStatus, IconName>> = {
  awaiting: 'clock',
  approved: 'check',
  void: 'block',
  closed: 'check-circle',
};

/**
 * A pro-forma's commercial status as an icon-and-word pill (finance area 1), the way
 * `app-approval-status-badge` shows a daily BOM's review. The icon is `aria-hidden`, so the text is
 * exactly `STATUS_LABELS`' word — what the list's «وضعیت» cell and the page's «وضعیت» fact read.
 * Not a button, not a chip, never a live region.
 */
@Component({
  selector: 'app-proforma-status-badge',
  imports: [Icon, MatIcon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <span [class]="'proforma-tag proforma-tag--' + status()">
      <mat-icon class="icon--small proforma-tag__icon" [appIcon]="icon()" />
      {{ label() }}
    </span>
  `,
  styleUrl: './proforma-tag.scss',
})
export class ProformaStatusBadge {
  readonly status = input.required<AppProformaStatus>();
  protected readonly label = computed(() => STATUS_LABELS[this.status()]);
  protected readonly icon = computed(() => ICONS[this.status()]);
}
