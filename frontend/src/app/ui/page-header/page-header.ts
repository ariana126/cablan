import { ChangeDetectionStrategy, Component, input } from '@angular/core';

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
 */
@Component({
  selector: 'app-page-header',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <header class="page-header">
      <div class="stack stack--hair">
        <h1 class="page-header__title" tabindex="-1">{{ heading() }}</h1>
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
      <div class="page-header__actions">
        <ng-content select="[pageHeaderActions]" />
      </div>
    </header>
  `,
  styleUrl: './page-header.scss',
})
export class PageHeader {
  readonly heading = input.required<string>();
  readonly description = input<string>();
  readonly descriptionDetail = input<string>();
}
