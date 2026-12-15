import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { PROBLEM } from '../../core/http/problem-details';
import { CONFLICT } from '../../core/http/testing/record-has-dependents-problem';
import {
  aProduct,
  ATTRIBUTES,
  NETWORK,
  NETWORK_PRODUCT,
} from '../../core/products/testing/classification-fixtures';
import { AddAttributeDialog } from './add-attribute-dialog';
import { NO_CONTENT, render, settle, squeeze } from './testing/render';
import { answerProductChanges, UNCONFIRMED } from './testing/unconfirmed-change';

const ADD_URL = { method: 'POST', url: '/api/product-families/network/attributes' };
const OTHER = { ...NETWORK_PRODUCT, id: 'network-2', fullName: 'کابل شبکه CCA 0.60 Legrand' };

const manyProducts = (count: number) =>
  Array.from({ length: count }, (_, index) => ({
    ...NETWORK_PRODUCT,
    id: `p${index + 1}`,
    fullName: `کابل ${index + 1}`,
  }));

async function setUp({ products = [NETWORK_PRODUCT], family = NETWORK } = {}) {
  const rendered = render(AddAttributeDialog, {
    dialogData: { family, attributes: ATTRIBUTES },
  });
  TestBed.inject(ApplicationRef).tick();
  for (const request of rendered.httpMock.match({ method: 'GET', url: '/api/products' })) {
    request.flush([aProduct(), ...products]);
  }
  await rendered.fixture.whenStable();
  return {
    ...rendered,
    async choose(label: string, option: string) {
      await (await rendered.select(label)).clickOptions({ text: option });
    },
  };
}

describe('AddAttributeDialog', () => {
  it('offers only the attributes the family lacks, placed last unless told', async () => {
    const { select, httpMock } = await setUp();

    const attribute = await select('ویژگی');
    await attribute.open();
    expect((await attribute.getOptions()).length).toBe(1);
    expect(await (await select('جایگاه در درخت')).getValueText()).toBe('پس از مارک');
    httpMock.verify();
  });

  it('adds it where told, with its values and each product’s, once confirmed', async () => {
    const { choose, checkbox, submit, httpMock, close } = await setUp();
    answerProductChanges(true);

    await choose('ویژگی', 'نوع بسته بندی');
    await choose('جایگاه در درخت', 'پس از جنس هادی');
    await (await checkbox('حلقه')).check();
    await (await checkbox('نمایش حلقه در نام')).uncheck();
    await choose('کابل شبکه مس 0.52 Legrand', 'حلقه');
    await submit();

    const addition = {
      attributeId: 'packing',
      position: 1,
      values: [{ valueId: 'coil', showInName: false }],
      productValues: [{ productId: 'network-1', valueId: 'coil' }],
    };
    const first = httpMock.expectOne(ADD_URL);
    expect(first.request.body).toEqual(addition);
    first.flush(UNCONFIRMED, CONFLICT);
    await settle();
    const second = httpMock.expectOne(ADD_URL);
    expect(second.request.body).toEqual({ ...addition, confirmed: true });
    second.flush(null, NO_CONTENT);
    await settle();

    expect(close).toHaveBeenCalledWith(true);
  });

  it('gives every product one value at once, each changeable after', async () => {
    const { choose, checkbox, submit, httpMock } = await setUp({
      products: [NETWORK_PRODUCT, OTHER],
    });
    await choose('ویژگی', 'نوع بسته بندی');
    await (await checkbox('حلقه')).check();
    await (await checkbox('قرقره')).check();

    await choose('یک مقدار برای همه محصولات', 'حلقه');
    await choose(OTHER.fullName, 'قرقره');
    await submit();

    expect(httpMock.expectOne(ADD_URL).request.body.productValues).toEqual([
      { productId: 'network-1', valueId: 'coil' },
      { productId: 'network-2', valueId: 'reel' },
    ]);
  });

  it('keeps the labels of the empty product selects off their centre', async () => {
    const { choose, checkbox, labelFloats } = await setUp({ products: [NETWORK_PRODUCT, OTHER] });
    await choose('ویژگی', 'نوع بسته بندی');
    await (await checkbox('حلقه')).check();

    expect(await labelFloats('یک مقدار برای همه محصولات')).toBe(true);
    expect(await labelFloats(OTHER.fullName)).toBe(true);
  });

  it('writes out below its select a name too long for the label of a phone', async () => {
    const long = {
      ...OTHER,
      fullName: 'کابل شبکه مس 0.52 U/FTP ترکیبی Legrand حلقه 305 متری با روکش LSZH',
    };
    const { choose, checkbox, root } = await setUp({ products: [NETWORK_PRODUCT, long] });
    await choose('ویژگی', 'نوع بسته بندی');
    await (await checkbox('حلقه')).check();

    const hints = Array.from(root.querySelectorAll('.products mat-hint'));
    expect(hints.map((hint) => squeeze(hint.textContent))).toEqual([long.fullName]);
  });

  it('takes a value no longer allowed back from the products', async () => {
    const { choose, checkbox, select } = await setUp();
    await choose('ویژگی', 'نوع بسته بندی');
    await (await checkbox('حلقه')).check();
    await (await checkbox('قرقره')).check();
    await choose(NETWORK_PRODUCT.fullName, 'حلقه');

    await (await checkbox('حلقه')).uncheck();

    expect(await (await select(NETWORK_PRODUCT.fullName)).getValueText()).toBe('');
  });

  it('names the products left without a value, and keeps what was chosen', async () => {
    const { choose, checkbox, submit, httpMock, alert, fixture, close } = await setUp();
    await choose('ویژگی', 'نوع بسته بندی');
    await (await checkbox('حلقه')).check();

    await submit();
    httpMock.expectOne(ADD_URL).flush(
      {
        type: PROBLEM.productFamilyAttributeValuesMissing,
        attributeName: 'نوع بسته بندی',
        products: [NETWORK_PRODUCT.fullName],
      },
      CONFLICT,
    );
    await settle();
    httpMock.expectOne({ method: 'GET', url: '/api/products' }).flush([NETWORK_PRODUCT]);
    await settle();
    await fixture.whenStable();

    expect(alert()).toContain(
      'مقدار «نوع بسته بندی» برای «کابل شبکه مس 0.52 Legrand» تعیین نشده است.',
    );
    expect(await (await checkbox('حلقه')).isChecked()).toBe(true);
    expect(close).not.toHaveBeenCalled();
  });

  it('saves once the value refused as missing is given, a product registered meanwhile included', async () => {
    const { choose, checkbox, submit, httpMock, close, fixture, alert } = await setUp();
    await choose('ویژگی', 'نوع بسته بندی');
    await (await checkbox('حلقه')).check();
    await choose(NETWORK_PRODUCT.fullName, 'حلقه');

    await submit();
    httpMock.expectOne(ADD_URL).flush(
      {
        type: PROBLEM.productFamilyAttributeValuesMissing,
        attributeName: 'نوع بسته بندی',
        products: [OTHER.fullName],
      },
      CONFLICT,
    );
    await settle();
    httpMock
      .expectOne({ method: 'GET', url: '/api/products' })
      .flush([aProduct(), NETWORK_PRODUCT, OTHER]);
    await settle();
    await fixture.whenStable();
    expect(alert()).toContain(OTHER.fullName);

    await choose(OTHER.fullName, 'حلقه');
    await submit();
    const request = httpMock.expectOne(ADD_URL);
    expect(request.request.body.productValues).toEqual([
      { productId: 'network-1', valueId: 'coil' },
      { productId: 'network-2', valueId: 'coil' },
    ]);
    request.flush(null, NO_CONTENT);
    await settle();
    expect(close).toHaveBeenCalledWith(true);
  });

  it('keeps the refusal when the products can’t be read again', async () => {
    const { choose, checkbox, submit, httpMock, fixture, alert } = await setUp();
    await choose('ویژگی', 'نوع بسته بندی');
    await (await checkbox('حلقه')).check();

    await submit();
    httpMock
      .expectOne(ADD_URL)
      .flush(
        { type: PROBLEM.productFamilyAttributeValuesMissing, products: [OTHER.fullName] },
        CONFLICT,
      );
    await settle();
    httpMock.expectOne({ method: 'GET', url: '/api/products' }).error(new ProgressEvent('error'));
    await settle();
    await fixture.whenStable();

    expect(alert()).toContain(OTHER.fullName);
  });

  it('gives the same value to all a second time', async () => {
    const { choose, checkbox, select } = await setUp({ products: [NETWORK_PRODUCT, OTHER] });
    await choose('ویژگی', 'نوع بسته بندی');
    await (await checkbox('حلقه')).check();
    await (await checkbox('قرقره')).check();
    await choose('یک مقدار برای همه محصولات', 'حلقه');
    await choose(OTHER.fullName, 'قرقره');

    await choose('یک مقدار برای همه محصولات', 'حلقه');

    expect(await (await select(OTHER.fullName)).getValueText()).toBe('حلقه');
  });

  it('keeps every select on one page up to 50 products', async () => {
    const { choose, checkbox, root } = await setUp({ products: manyProducts(50) });
    await choose('ویژگی', 'نوع بسته بندی');
    await (await checkbox('حلقه')).check();

    expect(root.querySelectorAll('.products mat-select')).toHaveLength(50);
    expect(root.querySelector('mat-paginator')).toBeNull();
  });

  it('pages and searches the selects beyond 50, giving one value to every product still', async () => {
    const { choose, checkbox, root, type, fixture, submit, httpMock } = await setUp({
      products: manyProducts(120),
    });
    await choose('ویژگی', 'نوع بسته بندی');
    await (await checkbox('حلقه')).check();
    await (await checkbox('قرقره')).check();
    expect(root.querySelectorAll('.products mat-select')).toHaveLength(50);

    root.querySelector<HTMLButtonElement>('.mat-mdc-paginator-navigation-next')?.click();
    await fixture.whenStable();
    expect(root.querySelector('.products')?.textContent).toContain('کابل 51');

    type('جستجوی محصول', 'کابل 120');
    await fixture.whenStable();
    expect(root.querySelectorAll('.products mat-select')).toHaveLength(1);

    await choose('یک مقدار برای همه محصولات', 'حلقه');
    await choose('کابل 120', 'قرقره');
    await submit();
    const { productValues } = httpMock.expectOne(ADD_URL).request.body;
    expect(productValues).toHaveLength(120);
    expect(productValues[119]).toEqual({ productId: 'p120', valueId: 'reel' });
  });

  it('refuses to save without an attribute', async () => {
    const { submit, root, httpMock, fixture } = await setUp();

    await submit();
    await fixture.whenStable();

    expect(squeeze(root.querySelector('mat-error')?.textContent)).toBe('ویژگی را انتخاب کنید.');
    httpMock.verify();
  });

  it('reads no products for a family that has none', async () => {
    const { root, httpMock } = await setUp({ family: { ...NETWORK, productCount: 0 } });

    httpMock.verify();
    expect(root.textContent).not.toContain('مقدار هر محصول این خانواده');
  });
});
