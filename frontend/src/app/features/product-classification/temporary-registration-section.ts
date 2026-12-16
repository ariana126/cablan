import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { MAT_SLIDE_TOGGLE_DEFAULT_OPTIONS, MatSlideToggle } from '@angular/material/slide-toggle';
import { finalize } from 'rxjs';

import { TemporaryProductsGateway } from '../../core/products/temporary-products-gateway';
import { DataSheet } from '../../ui/data-sheet/data-sheet';
import { ErrorBanner } from '../../ui/error-banner/error-banner';
import { classificationErrorMessage } from './server-errors';

/**
 * «ثبت محصول موقت» (issue #152): the System Admin's switch for registering products by their full name
 * alone, for the whole system, until the classification is complete.
 *
 * The switch shows the **saved** state: it is drawn once that has been read, and moves only when the
 * API has answered a change, so a refused one leaves it where it was.
 */
@Component({
  selector: 'app-temporary-registration-section',
  imports: [DataSheet, ErrorBanner, MatSlideToggle],
  providers: [
    {
      provide: MAT_SLIDE_TOGGLE_DEFAULT_OPTIONS,
      // A click asks for the change; `checked` alone moves the switch.
      useValue: { disableToggleValue: true, hideIcon: false, disabledInteractive: true },
    },
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-data-sheet
      [heading]="name"
      [loading]="stateResource.isLoading() || saving()"
      [loadingLabel]="
        saving() ? 'در حال ذخیره وضعیت ثبت محصول موقت' : 'در حال بارگذاری وضعیت ثبت محصول موقت'
      "
    >
      <div class="sheet-content">
        <p class="note">
          تا کامل شدن طبقه‌بندی، محصولی را که خانواده یا ویژگی‌هایش هنوز تعریف نشده است می‌توان فقط
          با نام کامل ثبت کرد. غیرفعال کردن آن، محصولات موقت ثبت شده را تغییر نمی‌دهد.
        </p>
        @if (refusal(); as cause) {
          <app-error-banner message="وضعیت ثبت محصول موقت تغییر نکرد." [detail]="cause" />
        }
        @if (stateResource.error()) {
          <app-error-banner
            message="وضعیت ثبت محصول موقت بارگذاری نشد."
            retryLabel="تلاش دوباره"
            (retry)="stateResource.reload()"
          />
        } @else {
          <!-- Drawn empty while loading: the lists below must not move under a click. -->
          <div class="switch">
            @if (known()) {
              <mat-slide-toggle
                [aria-label]="name"
                [checked]="enabled()"
                [disabled]="saving()"
                (toggleChange)="change()"
              />
              <span class="switch__state">{{ enabled() ? 'فعال' : 'غیرفعال' }}</span>
            }
          </div>
        }
      </div>
    </app-data-sheet>
  `,
  styleUrls: ['./section.scss', './temporary-registration-section.scss'],
})
export class TemporaryRegistrationSection {
  private readonly gateway = inject(TemporaryProductsGateway);

  protected readonly name = 'ثبت محصول موقت';

  protected readonly stateResource = rxResource({
    stream: () => this.gateway.isRegistrationEnabled(),
    defaultValue: false,
  });

  /** Read, so not the default. */
  protected readonly known = computed(
    () => this.stateResource.status() === 'resolved' || this.stateResource.status() === 'local',
  );
  protected readonly enabled = computed(() => this.known() && this.stateResource.value());

  protected readonly saving = signal(false);
  protected readonly refusal = signal('');

  protected change(): void {
    this.saving.set(true);
    this.refusal.set('');
    this.gateway
      .setRegistrationEnabled(!this.enabled())
      .pipe(finalize(() => this.saving.set(false)))
      .subscribe({
        next: (saved) => this.stateResource.set(saved),
        error: (error: unknown) => this.refusal.set(classificationErrorMessage(error)),
      });
  }
}
