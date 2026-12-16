import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';

import { ALL_PRODUCTS, ProductBranch } from '../../core/products/product-list';
import { AppProductFolder } from '../../core/products/product-folders-gateway';
import { productTreePath } from '../../core/products/product-tree';

interface Step {
  readonly name: string;
  readonly branch: ProductBranch;
}

/** The chosen branch's path from the root, each part above it a way back to that level. */
@Component({
  selector: 'app-product-path',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <nav class="path" aria-label="مسیر در درخت">
      <ol>
        @for (step of steps(); track $index) {
          <li>
            @if ($last) {
              <span class="path__current" aria-current="page">{{ step.name }}</span>
            } @else {
              <button type="button" class="path__step" (click)="chosen.emit(step.branch)">
                {{ step.name }}
              </button>
              <span class="path__separator" aria-hidden="true">›</span>
            }
          </li>
        }
      </ol>
    </nav>
  `,
  styleUrl: './product-path.scss',
})
export class ProductPath {
  readonly branch = input.required<ProductBranch>();
  readonly folders = input.required<readonly AppProductFolder[]>();

  readonly chosen = output<ProductBranch>();

  protected readonly steps = computed<readonly Step[]>(() => {
    const branch = this.branch();
    const root: Step = { name: 'تمام محصولات', branch: ALL_PRODUCTS };
    switch (branch.kind) {
      case 'all':
        return [root];
      case 'unclassified':
        return [root, { name: 'محصولات طبقه‌بندی‌نشده', branch }];
      case 'folder':
        return [
          root,
          ...productTreePath(this.folders(), branch.folderId).map(({ id, name }): Step => ({
            name,
            branch: { kind: 'folder', folderId: id },
          })),
        ];
    }
  });
}
