import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { MatIcon } from '@angular/material/icon';

import { AppReceiptState } from '../../core/finance/receipt-triage-gateway';
import { Icon, IconName } from '../../ui/icon/icon';
import { TRIAGE_STATE_LABELS } from './receipt-triage-labels';

const ICONS: Readonly<Record<AppReceiptState, IconName>> = {
  pending: 'clock',
  'to-sales': 'check',
  'set-aside': 'block',
};

/**
 * Where a receipt's triage stands, as an icon-and-word pill in the pro-forma tags' tones. The icon is
 * `aria-hidden`, so its text is exactly the state's label.
 */
@Component({
  selector: 'app-receipt-triage-state',
  imports: [Icon, MatIcon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <span [class]="'proforma-tag proforma-tag--' + state()">
      <mat-icon class="icon--small proforma-tag__icon" [appIcon]="icon()" />
      {{ label() }}
    </span>
  `,
  styleUrl: './proforma-tag.scss',
})
export class ReceiptTriageState {
  readonly state = input.required<AppReceiptState>();
  protected readonly label = computed(() => TRIAGE_STATE_LABELS[this.state()]);
  protected readonly icon = computed(() => ICONS[this.state()]);
}
