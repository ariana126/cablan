import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
  TestRequest,
} from '@angular/common/http/testing';
import { ApplicationRef, Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MatAutocompleteHarness } from '@angular/material/autocomplete/testing';
import { MatSelectHarness } from '@angular/material/select/testing';
import { provideRouter, Router, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';

import { provideJalaliDateAdapter } from '../../../core/material/jalali-date-adapter';

/**
 * For the specs of a finance page whose filters live in its address (area 8): the page is opened
 * through the router, so its query parameters reach it as they do in the app.
 */
export const text = (element: Element | null | undefined): string =>
  element?.textContent?.replace(/\s+/g, ' ').trim() ?? '';

export function tableOf(root: ParentNode, name: string) {
  const element = root.querySelector(`table[aria-label="${name}"]`);
  const rowsOf = (part: string) =>
    [...(element?.querySelectorAll(`${part} tr`) ?? [])].map((row) =>
      [...row.querySelectorAll('td, th')].map(text),
    );
  return { element, headers: rowsOf('thead')[0], rows: rowsOf('tbody') };
}

export function buttonsNamed(root: ParentNode, name: string): HTMLButtonElement[] {
  return [...root.querySelectorAll('button')].filter(
    (candidate) => (candidate.getAttribute('aria-label') ?? text(candidate)) === name,
  );
}

/** Opens `address`, whose path serves `page`, and leaves its one read unanswered. */
export async function openFiltered(address: string, page: Type<unknown>, api: string) {
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      provideRouter(
        [{ path: address.split('?')[0], component: page }],
        withComponentInputBinding(),
      ),
      provideJalaliDateAdapter(),
    ],
  });
  const harness = await RouterTestingHarness.create();
  await harness.navigateByUrl(`/${address}`, page);
  TestBed.inject(ApplicationRef).tick();
  const { fixture } = harness;
  const httpMock = TestBed.inject(HttpTestingController);
  const root = harness.routeNativeElement!;
  const loader = TestbedHarnessEnvironment.loader(fixture);

  return {
    root,
    httpMock,
    settled: () => fixture.whenStable(),
    /** The query of the address now, decoded. */
    query: () => ({ ...TestBed.inject(Router).parseUrl(TestBed.inject(Router).url).queryParams }),
    read: (): TestRequest => httpMock.expectOne({ method: 'GET', url: api }),
    async choose(label: string, option: string): Promise<void> {
      const field = [...root.querySelectorAll('mat-form-field')].find(
        (candidate) => text(candidate.querySelector('mat-label')) === label,
      );
      const index = [...root.querySelectorAll('mat-select')].indexOf(
        field!.querySelector('mat-select')!,
      );
      await (await loader.getAllHarnesses(MatSelectHarness))[index].clickOptions({ text: option });
      await fixture.whenStable();
    },
    async chooseCustomer(typed: string, option: RegExp): Promise<void> {
      const picker = await loader.getHarness(MatAutocompleteHarness);
      await picker.clear();
      await picker.enterText(typed);
      await (await picker.getOptions({ text: option }))[0].click();
      await fixture.whenStable();
    },
    async click(button: HTMLElement): Promise<void> {
      button.click();
      await fixture.whenStable();
    },
  };
}

export type FilteredPage = Awaited<ReturnType<typeof openFiltered>>;

/** Answers its read. */
export async function answered(page: FilteredPage, body: object): Promise<FilteredPage> {
  page.read().flush(body);
  await page.settled();
  return page;
}

const PROBLEMS = 'https://my-api-doc.dev/problems';

export async function refused(
  page: FilteredPage,
  status: number,
  type: string,
): Promise<FilteredPage> {
  page.read().flush({ type: `${PROBLEMS}/${type}`, status }, { status, statusText: type });
  await page.settled();
  return page;
}
