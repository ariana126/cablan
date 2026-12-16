import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { MatFormField, MatLabel } from '@angular/material/form-field';
import { MatOption, MatSelect } from '@angular/material/select';

import { ProductFilterField, ProductFilters } from '../../core/products/product-list';

export interface ProductFilterChange {
  readonly key: string;
  readonly values: readonly string[];
}

/** One multi-select per filter, applied as soon as a value is picked. */
@Component({
  selector: 'app-product-filters',
  imports: [MatFormField, MatLabel, MatOption, MatSelect],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="filter-bar filters" role="group" aria-label="فیلترهای محصولات">
      @for (field of fields(); track field.key) {
        <!-- The label never rests over an unset select, so its middle is always the select's own. -->
        <mat-form-field appearance="outline" subscriptSizing="dynamic" floatLabel="always">
          <mat-label>{{ field.label }}</mat-label>
          <mat-select
            multiple
            placeholder="همه"
            [value]="filters()[field.key] ?? []"
            [disabled]="field.options.length === 0"
            (selectionChange)="changed.emit({ key: field.key, values: $event.value })"
          >
            @for (option of field.options; track option.value) {
              <mat-option [value]="option.value">{{ option.label }}</mat-option>
            }
          </mat-select>
        </mat-form-field>
      }
    </div>
  `,
  styleUrl: './product-filters.scss',
})
export class ProductFiltersPanel {
  readonly fields = input.required<readonly ProductFilterField[]>();
  readonly filters = input.required<ProductFilters>();
  readonly changed = output<ProductFilterChange>();
}
