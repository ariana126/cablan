import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

import { PATH_SEPARATOR } from '../../core/products/product-tree';
import { AppProduct } from '../../core/products/products-gateway';
import { ProductCode } from './product-code';

/** «مشخصات محصول»: everything the product itself is, as facts; its own code, the least asked for,
 * last. */
@Component({
  selector: 'app-product-specifications',
  imports: [ProductCode],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <dl class="facts">
      <div class="facts__item facts__item--wide">
        <dt>نام کامل</dt>
        <dd>{{ product().fullName }}</dd>
      </div>
      <div class="facts__item">
        <dt>کد کامل</dt>
        <dd><app-product-code [code]="product().fullCode" /></dd>
      </div>
      <div class="facts__item">
        <dt>نحوه نام‌گذاری</dt>
        <dd>{{ product().naming === 'manual' ? 'دستی' : 'خودکار' }}</dd>
      </div>
      <div class="facts__item">
        <dt>خانواده محصول</dt>
        <dd>{{ product().familyName ?? 'طبقه‌بندی‌نشده' }}</dd>
      </div>
      @for (attribute of product().attributes; track attribute.attributeId) {
        <div class="facts__item">
          <dt>{{ attribute.attributeName }}</dt>
          <dd>{{ attribute.valueName }}</dd>
        </div>
      }
      <div class="facts__item facts__item--wide">
        <dt>مسیر در درخت</dt>
        <dd>{{ pathLabel() }}</dd>
      </div>
      <div class="facts__item">
        <dt>کد</dt>
        <dd><app-product-code [code]="product().code" /></dd>
      </div>
    </dl>
  `,
  styleUrl: './product-specifications.scss',
})
export class ProductSpecifications {
  readonly product = input.required<AppProduct>();
  /** The names of the folders it is filed in, from the root. */
  readonly path = input.required<readonly string[]>();

  protected readonly pathLabel = computed(() => this.path().join(PATH_SEPARATOR) || 'ریشه');
}
