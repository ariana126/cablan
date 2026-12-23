import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { MatIcon } from '@angular/material/icon';

import { AppSalesInvoiceFlag } from '../../core/finance/invoices-gateway';
import { Icon, IconName } from '../../ui/icon/icon';
import { SALES_INVOICE_FLAG_LABELS } from './sales-invoice-labels';

const ICONS: Readonly<Record<AppSalesInvoiceFlag, IconName>> = {
  'invoice-mismatch': 'receipt',
  'customer-mismatch': 'users',
  'no-detail-code': 'users',
  'bounced-cheque': 'alert',
  'bounced-cheque-awaiting': 'clock',
  'undecided-return': 'undo',
  'return-mismatch': 'alert',
};

/**
 * One follow-up flag of an invoice without a pro-forma (area 3b), drawn as `app-proforma-flag-tag`
 * draws the same flag of a pro-forma. The icon is `aria-hidden`, so its text is exactly the label.
 */
@Component({
  selector: 'app-invoice-flag-tag',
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
export class InvoiceFlagTag {
  readonly flag = input.required<AppSalesInvoiceFlag>();
  protected readonly label = computed(() => SALES_INVOICE_FLAG_LABELS[this.flag()]);
  protected readonly icon = computed(() => ICONS[this.flag()]);
}
