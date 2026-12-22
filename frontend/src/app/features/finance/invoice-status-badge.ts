import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { MatIcon } from '@angular/material/icon';

import { AppSalesInvoiceStatus } from '../../core/finance/invoices-gateway';
import { Icon } from '../../ui/icon/icon';
import { SALES_INVOICE_STATUS_LABELS } from './sales-invoice-labels';

/**
 * Whether an invoice's settlement terms are in force, as the pill a pro-forma's status is drawn in:
 * waiting for them like a pro-forma awaiting approval, or settled on like an approved one. Its text
 * is exactly the status's label.
 */
@Component({
  selector: 'app-invoice-status-badge',
  imports: [Icon, MatIcon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <span [class]="'proforma-tag proforma-tag--' + (withTerms() ? 'approved' : 'awaiting')">
      <mat-icon
        class="icon--small proforma-tag__icon"
        [appIcon]="withTerms() ? 'check' : 'clock'"
      />
      {{ label() }}
    </span>
  `,
  styleUrl: './proforma-tag.scss',
})
export class InvoiceStatusBadge {
  readonly status = input.required<AppSalesInvoiceStatus>();
  protected readonly withTerms = computed(() => this.status() === 'with-terms');
  protected readonly label = computed(() => SALES_INVOICE_STATUS_LABELS[this.status()]);
}
