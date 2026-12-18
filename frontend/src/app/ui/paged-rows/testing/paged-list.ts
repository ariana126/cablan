/**
 * Helpers for the specs of a list paged by `PagedRows`: one page of 20 and a second of 5.
 */

/** More records than one page holds. */
export const MANY = 25;

/**
 * `count` records made by `make`, given each one's number 1…`count` zero-padded to three digits
 * (`'001'`), so that no record's number is part of another's and a search for one finds only it.
 */
export function manyRecords<T>(make: (number: string) => T, count = MANY): T[] {
  return Array.from({ length: count }, (_, index) => make(String(index + 1).padStart(3, '0')));
}

/** The numbers `from`…`to` as `manyRecords` pads them. */
export function numbers(from: number, to: number): string[] {
  return Array.from({ length: to - from + 1 }, (_, index) => String(from + index).padStart(3, '0'));
}

/** The text of `column`'s cell in each row the table shows, in row order. */
export function columnTexts(root: HTMLElement, column: string): string[] {
  return Array.from(root.querySelectorAll(`tr.mat-mdc-row td.mat-column-${column}`)).map(
    (cell) => cell.textContent?.replace(/\s+/g, ' ').trim() ?? '',
  );
}

export function shownRowCount(root: HTMLElement): number {
  return root.querySelectorAll('tr.mat-mdc-row').length;
}

export function paginator(root: HTMLElement): Element | null {
  return root.querySelector('mat-paginator');
}

/** The sheet's «N نتیجه». */
export function resultCount(root: HTMLElement): string {
  return root.querySelector('.data-sheet__count')?.textContent?.trim() ?? '';
}

/** Clicks the paginator's «صفحه بعد». */
export async function nextPage(
  fixture: { whenStable(): Promise<unknown> },
  root: HTMLElement,
): Promise<void> {
  root.querySelector<HTMLButtonElement>('button.mat-mdc-paginator-navigation-next')!.click();
  await fixture.whenStable();
}

/** Types `text` into the sheet's search. */
export async function searchFor(
  fixture: { whenStable(): Promise<unknown> },
  root: HTMLElement,
  text: string,
): Promise<void> {
  const input = root.querySelector<HTMLInputElement>('app-table-search input')!;
  input.value = text;
  input.dispatchEvent(new Event('input'));
  await fixture.whenStable();
}
