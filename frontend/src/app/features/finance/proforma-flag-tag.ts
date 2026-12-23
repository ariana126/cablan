import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { MatIcon } from '@angular/material/icon';

import { AppProformaFlag } from '../../core/finance/proformas-gateway';
import { Icon, IconName } from '../../ui/icon/icon';
import { FLAG_LABELS } from './proforma-labels';

const ICONS: Readonly<Record<AppProformaFlag, IconName>> = {
  'expires-soon': 'clock',
  expired: 'alert',
  'no-validity-date': 'calendar',
  'no-detail-code': 'users',
  'incomplete-terms': 'list-check',
  'obligations-mismatch': 'scale',
  'invoice-to-convert': 'invoice',
  'invoice-mismatch': 'receipt',
  'customer-mismatch': 'users',
  'bounced-cheque': 'alert',
  'bounced-cheque-awaiting': 'clock',
  'undecided-return': 'undo',
  'return-mismatch': 'alert',
};

/**
 * One follow-up flag of a pro-forma (design §5.2) as an icon-and-word tag: expired, (area 2) the
 * obligations' mismatch with Nosa's amount, (area 3) an invoice's mismatch, (area 4) a customer
 * mismatch, (area 5) a bounced cheque and (area 7) a return's mismatch in the error pair, expiring
 * soon, incomplete terms, an invoice to convert, a bounced cheque awaiting collection and a return to
 * decide in the attention pair, the two missing-detail flags neutral. A state pill like
 * `app-proforma-status-badge`, not a `mat-chip`: nothing about it is interactive, and a chip set's
 * roles would add nothing a reader needs. The icon is `aria-hidden`, so its text is exactly the
 * flag's label.
 */
@Component({
  selector: 'app-proforma-flag-tag',
  imports: [Icon, MatIcon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <span [class]="'proforma-tag proforma-tag--' + flag()">
      <mat-icon class="icon--small proforma-tag__icon" [appIcon]="icon()" />
      {{ label() }}
    </span>
  `,
  styleUrl: './proforma-tag.scss',
})
export class ProformaFlagTag {
  readonly flag = input.required<AppProformaFlag>();
  protected readonly label = computed(() => FLAG_LABELS[this.flag()]);
  protected readonly icon = computed(() => ICONS[this.flag()]);
}
