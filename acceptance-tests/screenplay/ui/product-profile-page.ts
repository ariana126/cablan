import { Answerable } from '@serenity-js/core';
import { By, PageElement, PageElements } from '@serenity-js/web';
import { escapedForARegExp } from '../common/text-patterns';
import { SelectsPage } from './selects';

/** The three tabs of a product's page, by the words their names start with. */
export type ProductProfileTab =
  'مشخصات محصول' | 'روش‌های تولید (MI)' | 'آنالیزهای استاندارد';

/**
 * Lean Page Object for a product's own page, `/products/:id` («پرونده محصول», markup contract in
 * `docs/superpowers/plans/2026-12-16-product-management-ux.md`). Locates elements and reports what
 * they say — nothing else; the behaviour is `screenplay/bom-registration/product-profile.ts`.
 *
 * Only the chosen tab's content is in the page (Material detaches the others), and the content of a
 * closed expansion panel is hidden from role locators, so nothing here is scoped to its tab.
 * «ویرایش» and «تعریف آنالیز استاندارد» are the exceptions to watch: an open MI panel has buttons of
 * those names too, so `editButton` is for the first tab only.
 *
 * ASSUMPTION until a suite run confirms it: everything here follows the contract, not a rendered
 * page. The `dl` and the `.standard-bom__*` classes are not protected by the accessibility gate.
 */

const button = (name: string) =>
  PageElement.located(By.role('button', { name, exact: true })).describedAs(
    `product page button "${name}"`,
  );

export const ProductProfilePage = {
  /** The `<h1>`, the product's full name. */
  heading: (fullName: string) =>
    PageElement.located(
      By.role('heading', { name: fullName, level: 1, exact: true }),
    ).describedAs(`heading of the page of product "${fullName}"`),

  backLink: () =>
    PageElement.located(
      By.role('link', { name: 'بازگشت به فهرست محصولات', exact: true }),
    ).describedAs('back to the product list link'),

  editButton: () => button('ویرایش'),
  similarProductButton: () => button('تعریف محصول مشابه'),
  /** For a product without a family only. */
  classifyButton: () => button('طبقه‌بندی محصول'),

  tab: (name: ProductProfileTab) =>
    PageElement.located(
      By.role('tab', { name: new RegExp(`^${escapedForARegExp(name)}`) }),
    ).describedAs(`«${name}» tab`),

  /** What the chosen tab says. */
  tabContent: (name: ProductProfileTab) =>
    PageElement.located(
      By.role('tabpanel', { name: new RegExp(`^${escapedForARegExp(name)}`) }),
    ).describedAs(`content of the «${name}» tab`),

  /** The specifications' terms, and their values in the same order: each read together
   * (`common/texts-at-once.ts`). */
  terms: () =>
    PageElement.located(By.css('dl dt')).describedAs('specification terms'),
  values: () =>
    PageElement.located(By.css('dl dd')).describedAs('specification values'),

  // «روش‌های تولید (MI)»

  /** «افزودن روش تولید (MI)» (issue #167 — it was «تعریف روش تولید»). */
  defineMiButton: () => button('افزودن روش تولید (MI)'),

  /** The header of every MI's panel, told by the standard length it states: read together. */
  miHeaders: () =>
    PageElement.located(
      By.role('button', { name: /متراژ استاندارد/ }),
    ).describedAs("headers of the product's MIs"),

  /** The header of one MI's panel: its name starts with the code, and no longer code. */
  miHeader: (miCode: string) =>
    PageElement.located(
      By.role('button', {
        name: new RegExp(
          `^${escapedForARegExp(miCode)}(?![A-Za-z0-9-]).*متراژ استاندارد`,
        ),
      }),
    ).describedAs(`header of MI "${miCode}"`),

  /** Named by its `aria-label`, an accessible-only name issue #167 left as «اجزای روش تولید …». */
  compositionOf: (miCode: string) =>
    PageElement.located(
      By.role('table', { name: `اجزای روش تولید ${miCode}`, exact: true }),
    ).describedAs(`composition of MI "${miCode}"`),

  columnHeadersOf: (table: Answerable<PageElement>) =>
    PageElement.located(By.role('columnheader'))
      .of(table)
      .describedAs('column headers'),

  rowsOf: (table: Answerable<PageElement>) =>
    PageElements.located(By.role('row')).of(table).describedAs('rows'),

  cellsOf: (row: Answerable<PageElement>) =>
    PageElement.located(By.role('cell')).of(row).describedAs('cells'),

  /** In the open panel of an MI: the standard BOM form for that MI. */
  defineStandardBomButton: () => button('تعریف آنالیز استاندارد'),

  // «آنالیزهای استاندارد»

  miFilter: () =>
    SelectsPage.selectNamed('کد MI').describedAs('MI filter of standard BOMs'),

  /** The header of every standard BOM's panel, in order. */
  standardBomHeaders: () =>
    PageElements.located(
      By.css('[role="button"]:has(.standard-bom__mi-code)'),
    ).describedAs("headers of the product's standard BOMs"),

  standardBomMiCode: (header: Answerable<PageElement>) =>
    PageElement.located(By.css('.standard-bom__mi-code'))
      .of(header)
      .describedAs('MI code of the standard BOM'),

  /** «جاری», there for the current one only: read together, none or one. */
  standardBomCurrent: (header: Answerable<PageElement>) =>
    PageElement.located(By.css('.standard-bom__current'))
      .of(header)
      .describedAs('current mark of the standard BOM'),

  standardBomActive: (header: Answerable<PageElement>) =>
    PageElement.located(By.css('.standard-bom__active'))
      .of(header)
      .describedAs('active state of the standard BOM'),
};
