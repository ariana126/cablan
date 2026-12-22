import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { MatIcon } from '@angular/material/icon';

import { AppCustomerAccountFlag } from '../../core/finance/customer-accounts-gateway';
import { Icon, IconName } from '../../ui/icon/icon';
import { ACCOUNT_FLAG_LABELS } from './account-labels';

const ICONS: Readonly<Record<AppCustomerAccountFlag, IconName>> = {
  'unallocated-receipt': 'wallet',
  'cheque-mismatch': 'receipt',
  'receipt-mismatch': 'alert',
  'customer-mismatch': 'users',
  'bounced-cheque': 'alert',
  'bounced-cheque-awaiting': 'clock',
};

/**
 * One follow-up flag of a customer account (finance area 4) as an icon-and-word tag, in the
 * pro-forma tags' tones: a receipt to allocate and a bounced cheque awaiting collection (area 5) are
 * attention, the three mismatches and a bounced cheque nobody decided on are errors. The icon is `aria-hidden`, so its text is exactly the flag's label.
 */
@Component({
  selector: 'app-account-flag-tag',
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
export class AccountFlagTag {
  readonly flag = input.required<AppCustomerAccountFlag>();
  protected readonly label = computed(() => ACCOUNT_FLAG_LABELS[this.flag()]);
  protected readonly icon = computed(() => ICONS[this.flag()]);
}
