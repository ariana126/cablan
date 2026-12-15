import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  input,
  linkedSignal,
  output,
  signal,
  untracked,
  viewChildren,
} from '@angular/core';
import { MatButton, MatIconButton } from '@angular/material/button';
import { MatIcon } from '@angular/material/icon';

import {
  AppProductFamily,
  ProductFamiliesGateway,
} from '../../core/products/product-families-gateway';
import { DataSheet } from '../../ui/data-sheet/data-sheet';
import { ErrorBanner } from '../../ui/error-banner/error-banner';
import { Icon } from '../../ui/icon/icon';
import { PersianNumberPipe } from '../../ui/persian-number/persian-number-pipe';
import { ClassificationConfirmation } from './classification-confirmation';
import { classificationErrorMessage } from './server-errors';

/** Which of a family's two orders: the levels of its tree, or its values' order in names. */
export type AttributeOrder = 'tree' | 'name';

const TEXTS: Readonly<Record<AttributeOrder, { heading: string; note: string }>> = {
  tree: {
    heading: 'ترتیب در درخت',
    note: 'هر ویژگی یک سطح از درخت، زیر خانواده، است. مقادیر مجاز هر ویژگی به ویژگی‌های بالاتر از خودش بستگی دارد.',
  },
  name: {
    heading: 'ترتیب در نام',
    note: 'نام خودکار با نام خانواده شروع می‌شود و مقادیر ویژگی‌ها به این ترتیب پس از آن می‌آیند.',
  },
};

/**
 * One order of a family's attributes, moved a step at a time and saved as a whole. What was moved
 * stays when the save is refused or declined, and is dropped only once the saved order itself
 * changes. The tree's order is also where an attribute is taken off the family (`remove`).
 */
@Component({
  selector: 'app-attribute-order-section',
  imports: [DataSheet, ErrorBanner, Icon, MatButton, MatIcon, MatIconButton, PersianNumberPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-data-sheet [heading]="texts().heading">
      <div class="sheet-content">
        <p class="note">{{ texts().note }}</p>
        @if (error()) {
          <app-error-banner [message]="error()" />
        }
        <ol class="order">
          @for (attribute of ordered(); track $index; let index = $index) {
            <li class="order__row">
              <span class="order__position">{{ index + 1 | persianNumber }}</span>
              <span class="order__name">{{ attribute.name }}</span>
              <button
                matIconButton
                class="icon-button--small"
                type="button"
                #moveUpButton
                [attr.aria-label]="'بالا بردن ' + attribute.name"
                [disabled]="index === 0"
                (click)="move(index, -1)"
              >
                <mat-icon appIcon="move-up" />
              </button>
              <button
                matIconButton
                class="icon-button--small"
                type="button"
                #moveDownButton
                [attr.aria-label]="'پایین بردن ' + attribute.name"
                [disabled]="$last"
                (click)="move(index, 1)"
              >
                <mat-icon appIcon="move-down" />
              </button>
              @if (order() === 'tree') {
                <button
                  matIconButton
                  class="icon-button--small"
                  type="button"
                  [attr.aria-label]="'برداشتن ویژگی ' + attribute.name"
                  (click)="remove.emit(attribute)"
                >
                  <mat-icon appIcon="delete" />
                </button>
              }
            </li>
          }
        </ol>
        <div class="save">
          <span class="save__state" role="status">{{ changed() ? 'تغییرات ذخیره نشده' : '' }}</span>
          <button
            matButton="outlined"
            type="button"
            disabledInteractive
            [disabled]="saving() || !changed()"
            (click)="save($event)"
          >
            <mat-icon appIcon="save" />ذخیره ترتیب
          </button>
        </div>
      </div>
    </app-data-sheet>
  `,
  styleUrls: ['./section.scss', './attribute-order-section.scss'],
})
export class AttributeOrderSection {
  private readonly gateway = inject(ProductFamiliesGateway);
  private readonly confirmation = inject(ClassificationConfirmation);
  private readonly injector = inject(Injector);

  readonly family = input.required<AppProductFamily>();
  readonly order = input.required<AttributeOrder>();
  /** The order was saved. */
  readonly saved = output<void>();
  readonly remove = output<{ readonly id: string; readonly name: string }>();

  private readonly moveUpButtons = viewChildren<unknown, ElementRef<HTMLElement>>('moveUpButton', {
    read: ElementRef,
  });
  private readonly moveDownButtons = viewChildren<unknown, ElementRef<HTMLElement>>(
    'moveDownButton',
    { read: ElementRef },
  );

  protected readonly texts = computed(() => TEXTS[this.order()]);
  protected readonly saving = signal(false);
  protected readonly error = signal('');

  private readonly savedOrder = computed(() =>
    this.order() === 'tree'
      ? this.family().attributes.map(({ id }) => id)
      : this.family().nameOrder,
  );

  // Told apart by value, in a signal of its own: a reload that leaves the order as it was must not
  // drop what was moved.
  private readonly savedKey = computed(() => this.savedOrder().join());
  private readonly draft = linkedSignal<string, readonly string[]>({
    source: this.savedKey,
    computation: () => untracked(this.savedOrder),
  });

  protected readonly ordered = computed(() =>
    this.draft().flatMap((id) => this.family().attributes.find((each) => each.id === id) ?? []),
  );

  protected readonly changed = computed(() => this.draft().join() !== this.savedKey());

  /** Focus follows the moved attribute, onto its other button once it has reached an end. */
  protected move(index: number, step: -1 | 1): void {
    const target = index + step;
    const order = [...this.draft()];
    [order[index], order[target]] = [order[target], order[index]];
    this.draft.set(order);

    const reachedEnd = target === 0 || target === order.length - 1;
    const buttons = (step === -1) !== reachedEnd ? this.moveUpButtons : this.moveDownButtons;
    afterNextRender(() => buttons()[target]?.nativeElement.focus(), { injector: this.injector });
  }

  protected async save(event: Event): Promise<void> {
    // The button stays focusable while it has nothing to save, so it can still be pressed.
    if (this.saving() || !this.changed()) {
      return;
    }
    const order = [...this.draft()];
    const changes = this.order() === 'tree' ? { treeOrder: order } : { nameOrder: order };
    this.saving.set(true);
    this.error.set('');
    try {
      const result = await this.confirmation.save(
        (confirmed) => this.gateway.update(this.family().id, changes, confirmed),
        event.currentTarget as HTMLElement,
      );
      if (result.saved) {
        this.saved.emit();
      }
    } catch (error) {
      this.error.set(classificationErrorMessage(error));
    } finally {
      this.saving.set(false);
    }
  }
}
