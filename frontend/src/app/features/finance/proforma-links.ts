import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { MatButton } from '@angular/material/button';
import { MatIcon } from '@angular/material/icon';
import { RouterLink } from '@angular/router';

import {
  AppLinkKind,
  AppProformaDetail,
  AppProformaLink,
} from '../../core/finance/proformas-gateway';
import { DataSheet } from '../../ui/data-sheet/data-sheet';
import { Icon } from '../../ui/icon/icon';
import { LINK_TITLES, linkRelation, unlinkTitle } from './link-labels';
import { ProformaStatusBadge } from './proforma-status-badge';

interface LinkRow {
  readonly link: AppProformaLink;
  readonly relation: string;
  readonly removal: string;
}

/**
 * The region «پیوندها» of a pro-forma's page (finance area 7b, design §5.6): its own link to an old
 * pro-forma first, then the new ones that point at it, one `<li>` each. **An item says the relation
 * and the other's number, its status and the reason, and nothing more**: who and when are the
 * history's. The number leads to that pro-forma's page; one Nosa no longer holds is named by its
 * reference, with no page to lead to, and its link can still be removed. «ثبت جایگزینی» and «ثبت
 * الحاقیه» only while `canLink`. The page opens the dialogs.
 */
@Component({
  selector: 'app-proforma-links',
  imports: [DataSheet, Icon, MatButton, MatIcon, ProformaStatusBadge, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-data-sheet heading="پیوندها">
      @if (proforma().canLink) {
        <button
          sheetActions
          matButton="outlined"
          type="button"
          [disabled]="reading()"
          disabledInteractive
          (click)="onRecord('replacement')"
        >
          <mat-icon appIcon="resample" />
          {{ titles.replacement }}
        </button>
      }
      @if (proforma().canLink) {
        <button
          sheetActions
          matButton="outlined"
          type="button"
          [disabled]="reading()"
          disabledInteractive
          (click)="onRecord('add-on')"
        >
          <mat-icon appIcon="add" />
          {{ titles['add-on'] }}
        </button>
      }
      @if (rows().length === 0) {
        <p class="links-empty">پیوندی ثبت نشده است.</p>
      } @else {
        <ul class="links">
          @for (row of rows(); track row.link.holder) {
            <li class="link">
              <div class="link__facts">
                <span>
                  {{ row.relation }}
                  @if (row.link.number; as number) {
                    <a [routerLink]="['/finance/proformas', row.link.reference]"
                      ><bdi>{{ number }}</bdi></a
                    >
                  } @else {
                    <bdi>{{ row.link.reference }}</bdi> (در نوسا یافت نشد)
                  }
                </span>
                <app-proforma-status-badge [status]="row.link.status" />
                @if (row.link.reason; as reason) {
                  <span class="link__reason">{{ reason }}</span>
                }
              </div>
              <button
                matButton
                type="button"
                class="button--small"
                [disabled]="reading()"
                disabledInteractive
                (click)="onRemove(row.link)"
              >
                <mat-icon appIcon="delete" />
                {{ row.removal }}
              </button>
            </li>
          }
        </ul>
      }
    </app-data-sheet>
  `,
  styleUrl: './proforma-links.scss',
})
export class ProformaLinks {
  readonly proforma = input.required<AppProformaDetail>();
  /** The page is reading the pro-forma again: no dialog opens on what is shown. */
  readonly reading = input(false);
  /** «ثبت جایگزینی» or «ثبت الحاقیه» was pressed. */
  readonly record = output<AppLinkKind>();
  readonly remove = output<AppProformaLink>();

  protected readonly titles = LINK_TITLES;

  protected readonly rows = computed<readonly LinkRow[]>(() => {
    const { link, linkedFrom } = this.proforma();
    return [
      ...(link === null ? [] : [toRow(link, linkRelation(link.kind, 'to'))]),
      ...linkedFrom.map((from) => toRow(from, linkRelation(from.kind, 'from'))),
    ];
  });

  // A `disabledInteractive` button keeps the focus, and its clicks.
  protected onRecord(kind: AppLinkKind): void {
    if (!this.reading()) {
      this.record.emit(kind);
    }
  }

  protected onRemove(link: AppProformaLink): void {
    if (!this.reading()) {
      this.remove.emit(link);
    }
  }
}

function toRow(link: AppProformaLink, relation: string): LinkRow {
  return { link, relation, removal: unlinkTitle(link) };
}
