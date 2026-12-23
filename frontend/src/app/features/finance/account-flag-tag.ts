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
  'undecided-return': 'undo',
  'return-mismatch': 'alert',
  'return-before-start': 'calendar',
};

/**
 * One follow-up flag of a customer account (finance area 4) as an icon-and-word tag, in the
 * pro-forma tags' tones: a receipt to allocate, a bounced cheque awaiting collection (area 5) and a
 * return to decide (area 7) are attention, the mismatches and a bounced cheque nobody decided on are
 * errors, a return of an invoice from before the start is neutral: nothing can be done about it yet.
 * The icon is `aria-hidden`, so its text is exactly the flag's label.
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
