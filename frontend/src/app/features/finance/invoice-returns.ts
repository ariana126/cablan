import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';

import { AppReturnPart } from '../../core/finance/return-part';
import { RETURN_STATUS_LABELS, returnSummaryText } from './return-labels';

/** What was returned of an invoice, and the invoice's own words where the list is of several. */
export interface InvoiceReturn {
  readonly part: AppReturnPart;
  /** «فاکتور 10412»; `null` on the invoice's own page. */
  readonly invoice: string | null;
}

/**
 * What was returned of the invoices a page shows (finance area 7, design §5.7): one line each, «مرجوعی:
 * <n> (<amount> ریال)» then its status with « · » between. The sentence is the link to the customer's
 * account, the one place a return is decided; plain text for a customer without a detail code, who has
 * no account.
 */
@Component({
  selector: 'app-invoice-returns',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ul class="invoice-returns">
      @for (item of returns(); track item.part.reference) {
        <li>
          @if (item.invoice) {
            <span>{{ item.invoice }} · </span>
          }
          @if (item.part.detailCode; as detailCode) {
            <a
              class="invoice-returns__link"
              [routerLink]="['/finance/customer-accounts', detailCode]"
              >{{ summary(item.part) }}</a
            >
          } @else {
            <span>{{ summary(item.part) }}</span>
          }
          <span> · {{ status(item.part) }}</span>
        </li>
      }
    </ul>
  `,
  styleUrl: './invoice-returns.scss',
})
export class InvoiceReturns {
  readonly returns = input.required<readonly InvoiceReturn[]>();

  protected summary(part: AppReturnPart): string {
    return returnSummaryText(part);
  }

  protected status(part: AppReturnPart): string {
    return RETURN_STATUS_LABELS[part.status];
  }
}
