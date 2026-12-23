import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  viewChild,
} from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { form, FormField } from '@angular/forms/signals';
import {
  MatAccordion,
  MatExpansionPanel,
  MatExpansionPanelContent,
  MatExpansionPanelHeader,
  MatExpansionPanelTitle,
} from '@angular/material/expansion';
import { MatFormField, MatLabel } from '@angular/material/form-field';
import { MatProgressBar } from '@angular/material/progress-bar';
import { MatOption, MatSelect } from '@angular/material/select';

import { AppFollowUpKind, FollowUpsGateway } from '../../core/finance/follow-ups-gateway';
import { EmptyState } from '../../ui/empty-state/empty-state';
import { ErrorBanner } from '../../ui/error-banner/error-banner';
import { PageHeader } from '../../ui/page-header/page-header';
import { SearchableSelect } from '../../ui/searchable-select/searchable-select';
import { keepInAddress } from './address-filters';
import { customerFilterOptions, EVERY_CUSTOMER } from './finance-customers';
import { FollowUpGroupItems } from './follow-up-group';
import {
  FOLLOW_UP_KINDS,
  FollowUpFilter,
  followUpFilterFrom,
  followUpGroups,
  followUpKindLabel,
  followUpSummary,
  NO_FOLLOW_UPS,
} from './follow-up-labels';
import { readFailure } from './read-failure';

const EVERYTHING: FollowUpFilter = { customer: '', kind: '' };

const sameFilter = (one: FollowUpFilter, other: FollowUpFilter): boolean =>
  one.customer === other.customer && one.kind === other.kind;

const addressOf = ({ customer, kind }: FollowUpFilter) => ({
  customer: customer || null,
  kind: kind || null,
});

/**
 * `/finance/follow-ups` — «مالی › پیگیری‌ها» (finance area 8, design
 * `2026-12-22-finance-follow-up-design.md`): everything somebody still has to act on, a group per
 * kind with its count and total, each item leading to the page that puts it right. Read-only: an
 * item is never ticked off, it goes once its cause has.
 *
 * One read answers all of it; the two filters narrow it here and live in the address, so another
 * page can link to one kind. The first group is open, and is again whenever the filters change.
 *
 * The markup is a contract: a group's header is a button named exactly by its title («چک برگشتی: ۱
 * مورد، ۸٬۰۰۰٬۰۰۰ ریال»), its open panel a region of the same name holding a table named by the kind.
 */
@Component({
  selector: 'app-follow-ups-page',
  imports: [
    EmptyState,
    ErrorBanner,
    FollowUpGroupItems,
    FormField,
    MatAccordion,
    MatExpansionPanel,
    MatExpansionPanelContent,
    MatExpansionPanelHeader,
    MatExpansionPanelTitle,
    MatFormField,
    MatLabel,
    MatOption,
    MatProgressBar,
    MatSelect,
    PageHeader,
    SearchableSelect,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page stack">
      <app-page-header
        heading="پیگیری‌ها"
        description="آنچه در فروش و وصول به اقدام نیاز دارد، با راه بستن هر مورد؛ مبالغ به ریال"
      />

      @if (followUpsResource.isLoading()) {
        <mat-progress-bar mode="indeterminate" aria-label="در حال بارگذاری پیگیری‌ها" />
      } @else if (failure(); as failed) {
        @switch (failed) {
          @case ('sales-data-unavailable') {
            <app-error-banner
              message="اطلاعات نوسا در دسترس نیست."
              detail="موارد پیگیری مستقیم از نوسا خوانده می‌شوند؛ کمی بعد دوباره تلاش کنید."
              retryLabel="تلاش دوباره"
              (retry)="followUpsResource.reload()"
            />
          }
          @case ('forbidden') {
            <app-error-banner message="شما دسترسی لازم برای مشاهده این بخش را ندارید." />
          }
          @default {
            <app-error-banner
              message="پیگیری‌ها بارگذاری نشد."
              retryLabel="تلاش دوباره"
              (retry)="followUpsResource.reload()"
            />
          }
        }
      } @else {
        <div class="filter-bar" role="group" aria-label="فیلترهای پیگیری‌ها">
          <app-searchable-select
            class="follow-ups__filter"
            label="مشتری"
            [field]="filterForm.customer"
            [options]="customerOptions()"
            [placeholder]="everyCustomer"
            floatLabel="always"
            subscriptSizing="dynamic"
          />
          <mat-form-field
            class="follow-ups__filter"
            appearance="outline"
            subscriptSizing="dynamic"
            floatLabel="always"
          >
            <mat-label>نوع</mat-label>
            <mat-select [formField]="filterForm.kind">
              <mat-option value="">همه</mat-option>
              @for (kind of kinds; track kind) {
                <mat-option [value]="kind">{{ kindLabel(kind) }}</mat-option>
              }
            </mat-select>
          </mat-form-field>
        </div>

        <!-- In place before a filter changes, so the change is announced; it names no group. -->
        <p class="visually-hidden" role="status">{{ summary() }}</p>

        @if (groups().length === 0) {
          <app-empty-state
            [message]="nothing"
            [actionLabel]="filtered() ? 'پاک کردن فیلترها' : undefined"
            (action)="clearFilters()"
          />
        } @else {
          <mat-accordion class="follow-ups" multi displayMode="flat">
            @for (group of groups(); track group.kind) {
              <mat-expansion-panel
                [expanded]="openKinds().has(group.kind)"
                (expandedChange)="setOpen(group.kind, $event)"
              >
                <mat-expansion-panel-header>
                  <mat-panel-title class="follow-ups__title">{{ group.title }}</mat-panel-title>
                </mat-expansion-panel-header>
                <ng-template matExpansionPanelContent>
                  <app-follow-up-group [group]="group" />
                </ng-template>
              </mat-expansion-panel>
            }
          </mat-accordion>
        }
      }
    </div>
  `,
  styleUrl: './follow-ups-page.scss',
})
export class FollowUpsPage {
  private readonly gateway = inject(FollowUpsGateway);

  /** The address's filters, bound from its query. */
  readonly customer = input<string>();
  readonly kind = input<string>();

  /** Not the customer's box, which opens its list on focus. */
  private readonly kindSelect = viewChild(MatSelect);

  protected readonly everyCustomer = EVERY_CUSTOMER;
  protected readonly kinds = FOLLOW_UP_KINDS;
  protected readonly kindLabel = followUpKindLabel;
  protected readonly nothing = NO_FOLLOW_UPS;

  protected readonly followUpsResource = rxResource({ stream: () => this.gateway.list() });

  protected readonly failure = computed(() => readFailure(this.followUpsResource.error()));

  private readonly items = computed(() =>
    this.followUpsResource.hasValue() ? this.followUpsResource.value() : null,
  );

  private readonly addressed = computed(
    () => followUpFilterFrom({ customer: this.customer(), kind: this.kind() }, this.items() ?? []),
    { equal: sameFilter },
  );

  private readonly filter = linkedSignal(() => this.addressed());
  protected readonly filterForm = form(this.filter);

  protected readonly filtered = computed(() => !sameFilter(this.filter(), EVERYTHING));
  protected readonly customerOptions = computed(() => customerFilterOptions(this.items() ?? []));
  protected readonly groups = computed(() => followUpGroups(this.items() ?? [], this.filter()));

  protected readonly summary = computed(() => followUpSummary(this.groups()));

  protected readonly openKinds = linkedSignal<ReadonlySet<AppFollowUpKind>>(
    () =>
      new Set(
        this.groups()
          .slice(0, 1)
          .map(({ kind }) => kind),
      ),
  );

  constructor() {
    keepInAddress(
      computed(() => (this.items() === null ? null : addressOf(this.filter()))),
      computed(() => (this.items() === null ? null : addressOf(this.addressed()))),
    );
  }

  protected setOpen(kind: AppFollowUpKind, open: boolean): void {
    this.openKinds.update((kinds) => {
      const next = new Set(kinds);
      if (open) {
        next.add(kind);
      } else {
        next.delete(kind);
      }
      return next;
    });
  }

  /** The button goes with the empty state, so the focus moves to a filter first. */
  protected clearFilters(): void {
    this.kindSelect()?.focus();
    this.filter.set(EVERYTHING);
  }
}
