import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { Role } from '../../api/model';
import { signInAs } from '../../core/identity/testing/sign-in-as';
import { ATTRIBUTES, NETWORK } from '../../core/products/testing/classification-fixtures';
import { DeleteDialog, DeleteDialogData } from './delete-dialog';
import { FamilyFormDialog } from './family-form-dialog';
import { NameDialog, NameDialogData } from './name-dialog';
import { ProductClassificationPage } from './product-classification-page';
import { render, squeeze } from './testing/render';
import { answerDialogs } from './testing/unconfirmed-change';

const FAMILIES = { method: 'GET', url: '/api/product-families' };
const ATTRIBUTES_URL = { method: 'GET', url: '/api/product-attributes' };
const SWITCH = { method: 'GET', url: '/api/temporary-product-registration' };
const FORBIDDEN = { status: 403, statusText: 'Forbidden' };

const EMPTY_FAMILY = {
  ...NETWORK,
  id: 'new',
  name: 'کابل آنتن',
  productCount: 0,
  allowedValues: [],
};

async function setUp({ families = [NETWORK, EMPTY_FAMILY], attributes = ATTRIBUTES } = {}) {
  const rendered = render(ProductClassificationPage);
  TestBed.inject(ApplicationRef).tick();
  rendered.httpMock.expectOne(FAMILIES).flush(families);
  rendered.httpMock.expectOne(ATTRIBUTES_URL).flush(attributes);
  await rendered.fixture.whenStable();
  return {
    ...rendered,
    expectReload() {
      TestBed.inject(ApplicationRef).tick();
      rendered.httpMock.expectOne(FAMILIES).flush(families);
      rendered.httpMock.expectOne(ATTRIBUTES_URL).flush(attributes);
    },
  };
}

describe('ProductClassificationPage', () => {
  beforeEach(() => localStorage.clear());

  // Issue #152.
  it.each([
    [Role.system_admin, true],
    [Role.factory_manager, false],
  ])('for %s, has and reads the temporary registration switch: %s', async (role, shown) => {
    const { root, httpMock } = render(ProductClassificationPage);
    await signInAs(role, httpMock);
    TestBed.inject(ApplicationRef).tick();

    expect(httpMock.match(SWITCH)).toHaveLength(shown ? 1 : 0);
    expect(root.querySelector('app-temporary-registration-section') !== null).toBe(shown);
  });

  it('keeps the switch when the families could not be read', async () => {
    const { fixture, root, httpMock, alert } = render(ProductClassificationPage);
    await signInAs(Role.system_admin, httpMock);
    TestBed.inject(ApplicationRef).tick();
    httpMock.expectOne(SWITCH).flush({ enabled: false });
    httpMock.expectOne(FAMILIES).error(new ProgressEvent('error'));
    httpMock.expectOne(ATTRIBUTES_URL).flush([]);
    await fixture.whenStable();

    expect(alert()).toContain('طبقه‌بندی محصولات بارگذاری نشد.');
    expect(root.querySelector('[role="switch"]')).not.toBeNull();
  });

  it('lists each family: its page, its levels, its products, and whether values are missing', async () => {
    const { root } = await setUp();

    expect(squeeze(root.querySelector('h1')?.textContent)).toBe('طبقه‌بندی محصولات');
    const links = Array.from(root.querySelectorAll<HTMLAnchorElement>('a'));
    expect(links.map((link) => [squeeze(link.textContent), link.getAttribute('href')])).toEqual([
      ['کابل شبکه', '/families/network'],
      ['کابل آنتن', '/families/new'],
    ]);
    const [network, antenna] = Array.from(root.querySelectorAll('.row')).map((row) =>
      squeeze(row.textContent),
    );
    expect(network).toContain('جنس هادی › مقطع هادی › نوع کابل › مارک');
    expect(network).toContain('۱ محصول');
    expect(network).not.toContain('مقادیر مجاز ناقص');
    expect(antenna).toContain('مقادیر مجاز ناقص');
  });

  it('has every value’s buttons on the page at once, and says where an attribute is used', async () => {
    const { findButton, root } = await setUp();

    expect(findButton('تغییر نام مقدار مس')).toBeDefined();
    expect(findButton('حذف مقدار قرقره')).toBeDefined();
    const meta = Array.from(root.querySelectorAll('.row--attribute .row__meta')).map((each) =>
      squeeze(each.textContent),
    );
    expect(meta[0]).toBe('در کابل شبکه، کابل آنتن');
    expect(meta.at(-1)).toBe('در هیچ خانواده‌ای نیست');
  });

  it('opens the page of a family just defined', async () => {
    const { press } = await setUp();
    answerDialogs(new Map([[FamilyFormDialog, 'antenna']]));
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);

    await press('خانواده جدید');

    expect(navigate).toHaveBeenCalledWith(['/product-classification/families', 'antenna']);
  });

  it.each([
    ['ویژگی جدید', { method: 'POST', url: '/api/product-attributes' }, { name: 'تازه' }],
    [
      'تغییر نام ویژگی مارک',
      { method: 'PATCH', url: '/api/product-attributes/brand' },
      { name: 'تازه' },
    ],
    [
      'مقدار جدید برای مارک',
      { method: 'POST', url: '/api/product-attributes/brand/values' },
      { name: 'تازه' },
    ],
    [
      'تغییر نام مقدار Legrand',
      { method: 'PATCH', url: '/api/product-attributes/brand/values/legrand' },
      { name: 'تازه', confirmed: true },
    ],
  ])('«%s» saves a name and reloads', async (button, request, body) => {
    const { press, httpMock, expectReload } = await setUp();
    const open = answerDialogs(new Map([[NameDialog, { answer: undefined }]]));

    await press(button);

    expectReload();
    const { save } = open.mock.calls[0][1]?.data as NameDialogData;
    save('تازه', true).subscribe();
    expect(httpMock.expectOne(request).request.body).toEqual(body);
  });

  it.each([
    ['حذف ویژگی مارک', '/api/product-attributes/brand'],
    ['حذف مقدار Legrand', '/api/product-attributes/brand/values/legrand'],
  ])('«%s» asks first, then reloads', async (button, url) => {
    const { press, httpMock, expectReload } = await setUp();
    const open = answerDialogs(new Map([[DeleteDialog, true]]));

    await press(button);

    expectReload();
    (open.mock.calls[0][1]?.data as DeleteDialogData).remove().subscribe();
    httpMock.expectOne({ method: 'DELETE', url });
  });

  it('reloads nothing after a dialog that saved nothing', async () => {
    const { press, httpMock } = await setUp();
    answerDialogs(new Map());

    await press('ویژگی جدید');
    await press('حذف ویژگی مارک');
    TestBed.inject(ApplicationRef).tick();

    httpMock.verify();
  });

  it('says what to do first when nothing is defined', async () => {
    const { root } = await setUp({ families: [], attributes: [] });

    expect(root.textContent).toContain('هنوز خانواده‌ای تعریف نشده است.');
    expect(root.textContent).toContain('هنوز ویژگی‌ای تعریف نشده است.');
  });

  it('tells a visitor without access, and offers nothing to press', async () => {
    const { fixture, httpMock, alert, findButton } = render(ProductClassificationPage);
    TestBed.inject(ApplicationRef).tick();
    httpMock.expectOne(FAMILIES).flush({}, FORBIDDEN);
    httpMock.expectOne(ATTRIBUTES_URL).flush({}, FORBIDDEN);
    await fixture.whenStable();

    expect(alert()).toContain('دسترسی لازم');
    expect(findButton('خانواده جدید')).toBeUndefined();
  });

  it('offers another try when loading failed', async () => {
    const { fixture, httpMock, alert, press } = render(ProductClassificationPage);
    TestBed.inject(ApplicationRef).tick();
    httpMock.expectOne(FAMILIES).error(new ProgressEvent('error'));
    httpMock.expectOne(ATTRIBUTES_URL).flush([]);
    await fixture.whenStable();

    expect(alert()).toContain('طبقه‌بندی محصولات بارگذاری نشد.');
    await press('تلاش دوباره');
    TestBed.inject(ApplicationRef).tick();
    httpMock.expectOne(FAMILIES);
  });
});
