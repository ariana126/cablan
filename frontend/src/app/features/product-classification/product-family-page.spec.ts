import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { describe, expect, it, vi } from 'vitest';

import { ATTRIBUTES, NETWORK } from '../../core/products/testing/classification-fixtures';
import { AddAttributeDialog } from './add-attribute-dialog';
import { DeleteDialog, DeleteDialogData } from './delete-dialog';
import { NameDialog, NameDialogData } from './name-dialog';
import { ProductFamilyPage } from './product-family-page';
import { render, squeeze } from './testing/render';
import { answerDialogs } from './testing/unconfirmed-change';

const FAMILIES = { method: 'GET', url: '/api/product-families' };
const ATTRIBUTES_URL = { method: 'GET', url: '/api/product-attributes' };

async function setUp(id = 'network') {
  const rendered = render(ProductFamilyPage, { inputs: { id } });
  const answer = () => {
    TestBed.inject(ApplicationRef).tick();
    rendered.httpMock.expectOne(FAMILIES).flush([NETWORK]);
    rendered.httpMock.expectOne(ATTRIBUTES_URL).flush(ATTRIBUTES);
  };
  answer();
  await rendered.fixture.whenStable();
  return { ...rendered, expectReload: answer };
}

describe('ProductFamilyPage', () => {
  it('shows the family’s name, its way back, and its three sections', async () => {
    const { root } = await setUp();

    expect(squeeze(root.querySelector('h1')?.textContent)).toBe('کابل شبکه');
    expect(root.querySelector('a')?.getAttribute('href')).toBe('/product-classification');
    const regions = Array.from(root.querySelectorAll('section[aria-labelledby]')).map((section) =>
      squeeze(root.querySelector(`#${section.getAttribute('aria-labelledby')}`)?.textContent),
    );
    expect(regions).toEqual(['مقادیر مجاز', 'ترتیب در درخت', 'ترتیب در نام']);
  });

  it('keeps what a section has not saved when another one reloads the page', async () => {
    const { checkbox, press, expectReload, fixture } = await setUp();
    answerDialogs(new Map([[DeleteDialog, true]]));
    await (await checkbox('CCA')).uncheck();

    await press('برداشتن ویژگی مارک');
    expectReload();
    await fixture.whenStable();

    expect(await (await checkbox('CCA')).isChecked()).toBe(false);
  });

  it('renames the family, confirmed when its products change', async () => {
    const { press, expectReload, httpMock } = await setUp();
    const open = answerDialogs(new Map([[NameDialog, { answer: undefined }]]));

    await press('تغییر نام خانواده');

    expectReload();
    (open.mock.calls[0][1]?.data as NameDialogData).save('کابل داده', true).subscribe();
    expect(
      httpMock.expectOne({ method: 'PATCH', url: '/api/product-families/network' }).request.body,
    ).toEqual({ name: 'کابل داده', confirmed: true });
  });

  it('opens the dialog that adds an attribute, and reloads once it has', async () => {
    const { press, expectReload } = await setUp();
    const open = answerDialogs(new Map([[AddAttributeDialog, true]]));

    await press('افزودن ویژگی');

    expect(open).toHaveBeenCalledWith(AddAttributeDialog, {
      data: { family: NETWORK, attributes: ATTRIBUTES },
    });
    expectReload();
  });

  it('asks before taking an attribute off, saying which', async () => {
    const { press, httpMock, expectReload } = await setUp();
    const open = answerDialogs(new Map([[DeleteDialog, true]]));

    await press('برداشتن ویژگی مارک');

    expectReload();
    const data = open.mock.calls[0][1]?.data as DeleteDialogData;
    expect(data.action).toBe('برداشتن ویژگی');
    expect(data.message).toContain('«مارک»');
    data.remove().subscribe();
    httpMock.expectOne({
      method: 'DELETE',
      url: '/api/product-families/network/attributes/brand',
    });
  });

  it('goes back to the classification once the family is deleted', async () => {
    const { press, httpMock } = await setUp();
    const open = answerDialogs(new Map([[DeleteDialog, true]]));
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);

    await press('حذف خانواده');

    expect(navigate).toHaveBeenCalledWith(['/product-classification']);
    (open.mock.calls[0][1]?.data as DeleteDialogData).remove().subscribe();
    httpMock.expectOne({ method: 'DELETE', url: '/api/product-families/network' });
  });

  it('says a family was not found, and offers nothing to press', async () => {
    const { alert, findButton } = await setUp('gone');

    expect(alert()).toContain('این خانواده پیدا نشد.');
    expect(findButton('حذف خانواده')).toBeUndefined();
  });

  it('offers another try when loading failed', async () => {
    const { fixture, httpMock, alert, findButton } = render(ProductFamilyPage, {
      inputs: { id: 'network' },
    });
    TestBed.inject(ApplicationRef).tick();
    httpMock.expectOne(FAMILIES).flush([NETWORK]);
    httpMock.expectOne(ATTRIBUTES_URL).error(new ProgressEvent('error'));
    await fixture.whenStable();

    expect(alert()).toContain('خانواده محصول بارگذاری نشد.');
    expect(findButton('تلاش دوباره')).toBeDefined();
  });
});
