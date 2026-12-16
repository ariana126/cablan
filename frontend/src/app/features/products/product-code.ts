import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

/**
 * A full code, each segment on its own with the stylesheet spacing the «/» between them, so the text
 * — what is read and copied — stays exactly the code (issue #140). Left to right, isolated.
 */
@Component({
  selector: 'app-product-code',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<bdi class="cell-id" dir="ltr">
    @for (segment of segments(); track $index) {
      @if (!$first) {
        <span class="separator">/</span><wbr />
      }
      <span class="segment">{{ segment }}</span>
    }
  </bdi>`,
  styleUrl: './product-code.scss',
})
export class ProductCode {
  /** `null` for a product from before the tree, read «-». */
  readonly code = input.required<string | null>();

  protected readonly segments = computed(() => (this.code() ?? '-').split('/'));
}
