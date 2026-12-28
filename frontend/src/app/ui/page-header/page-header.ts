import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  input,
  viewChild,
} from '@angular/core';

import { ListBarStickiness } from '../list-bar-stickiness/list-bar-stickiness';

/**
 * How every page opens: the page title as the one `<h1>`, a one-line description under it, and the
 * page's actions at the end. Secondary actions come first and the one filled action last, in the
 * projected `[pageHeaderActions]` slot, so the primary action sits where the eye ends.
 *
 * `[pageHeaderFact]` is for a fact that belongs to the title itself, under it: a record's code.
 *
 * The description is optional on purpose: it says what the page is for, in words someone wrote for
 * that page. A page with no such sentence renders none rather than a placeholder.
 *
 * `descriptionDetail` is the part of the description that steps aside on a phone: it follows the
 * description in the same paragraph, so a desktop reads one sentence, and below 40rem of viewport
 * it is hidden (`page-header.scss`), leaving the short first part.
 *
 * On a computer the actions ride in the band of whichever list's bar is stuck under the app bar
 * (issue #182, `ListBarStickiness`): the same buttons, turned `fixed` where they are in the DOM. An
 * empty box of their size keeps their place, so the header's height never changes above the visitor.
 * The slot is registered whether or not it holds anything: many pages add their buttons only once
 * the role or the data is known, and it is its measured size that says whether there are any.
 */
@Component({
  selector: 'app-page-header',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <header class="page-header">
      <div class="stack stack--hair">
        <h1 #title class="page-header__title" tabindex="-1">{{ heading() }}</h1>
        @if (description(); as text) {
          <!-- The interpolation in its own container: the whitespace-only text around it is then
               dropped, so the detail follows the description with no space between them. -->
          <p class="page-header__description">
            <ng-container>{{ text }}</ng-container>
            @if (descriptionDetail(); as detail) {
              <span class="page-header__description-detail">{{ detail }}</span>
            }
          </p>
        }
        <ng-content select="[pageHeaderFact]" />
      </div>
      <div #actions class="page-header__actions">
        <ng-content select="[pageHeaderActions]" />
      </div>
    </header>
  `,
  styleUrl: './page-header.scss',
  host: {
    '[class.page-header--actions-raised]': 'raised() !== null',
    '[style.--page-header-raised-block-start]': 'raised()?.blockStart',
    '[style.--page-header-raised-inline-end]': 'raised()?.inlineEnd',
    '[style.--page-header-raised-max-inline-size]': 'raised()?.maxInlineSize',
    '[style.--page-header-actions-inline-size]': 'raised()?.inlineSize',
    '[style.--page-header-actions-block-size]': 'raised()?.blockSize',
  },
})
export class PageHeader {
  readonly heading = input.required<string>();
  readonly description = input<string>();
  readonly descriptionDetail = input<string>();

  private readonly stickiness = inject(ListBarStickiness);
  private readonly title = viewChild.required<ElementRef<HTMLElement>>('title');
  private readonly actions = viewChild.required<ElementRef<HTMLElement>>('actions');

  /** The raised actions' place in the band and the size to keep for them here, as CSS lengths. */
  protected readonly raised = computed(() => {
    const stuck = this.stickiness.stuck();
    const size = this.stickiness.actionsSize();
    if (stuck === null || size === null) {
      return null;
    }
    return {
      blockStart: `calc(var(--cablan-app-bar-height) + ${stuck.actionsOffset}px)`,
      inlineEnd: `calc(${stuck.inlineEnd}px + var(--cablan-space-4))`,
      maxInlineSize: `calc(${stuck.inlineSize}px - 2 * var(--cablan-space-4))`,
      inlineSize: `${size.inlineSize}px`,
      blockSize: `${size.blockSize}px`,
    };
  });

  /** For a page whose content was read again and took the focused element with it. */
  focusHeading(): void {
    this.title().nativeElement.focus();
  }

  constructor() {
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      destroyRef.onDestroy(this.stickiness.registerActions(this.actions().nativeElement));
    });
  }
}
