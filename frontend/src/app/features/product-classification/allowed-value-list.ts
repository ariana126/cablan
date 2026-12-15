import { ChangeDetectionStrategy, Component, computed, input, model } from '@angular/core';
import { MatCheckbox } from '@angular/material/checkbox';

import { AllowedValueDto } from '../../api/model';
import { AppAttributeValue } from '../../core/products/product-attributes-gateway';

/**
 * An attribute's values to allow some of: a checkbox each, and beside a ticked one whether it is
 * part of automatic names — «نمایش مس در نام», on to start with.
 */
@Component({
  selector: 'app-allowed-value-list',
  imports: [MatCheckbox],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ul class="values">
      @for (row of rows(); track row.value.id) {
        <li class="values__row">
          <mat-checkbox [checked]="row.allowed" (change)="allow(row.value.id, $event.checked)">
            {{ row.value.name }}
          </mat-checkbox>
          @if (row.allowed) {
            <mat-checkbox
              [checked]="row.showInName"
              (change)="showInName(row.value.id, $event.checked)"
            >
              نمایش {{ row.value.name }} در نام
            </mat-checkbox>
          }
        </li>
      }
    </ul>
  `,
  styleUrl: './allowed-value-list.scss',
})
export class AllowedValueList {
  /** Every value the attribute has. */
  readonly values = input.required<readonly AppAttributeValue[]>();
  /** The ones allowed, in the attribute's own order. */
  readonly allowed = model.required<readonly AllowedValueDto[]>();

  protected readonly rows = computed(() => {
    const allowed = new Map(this.allowed().map((value) => [value.valueId, value.showInName]));
    return this.values().map((value) => ({
      value,
      allowed: allowed.has(value.id),
      showInName: allowed.get(value.id) ?? false,
    }));
  });

  protected allow(valueId: string, allowed: boolean): void {
    this.allowed.update((current) =>
      this.inOrder([
        ...current.filter((value) => value.valueId !== valueId),
        ...(allowed ? [{ valueId, showInName: true }] : []),
      ]),
    );
  }

  protected showInName(valueId: string, showInName: boolean): void {
    this.allowed.update((current) =>
      current.map((value) => (value.valueId === valueId ? { valueId, showInName } : value)),
    );
  }

  private inOrder(allowed: readonly AllowedValueDto[]): AllowedValueDto[] {
    return this.values().flatMap(({ id }) => allowed.find(({ valueId }) => valueId === id) ?? []);
  }
}
