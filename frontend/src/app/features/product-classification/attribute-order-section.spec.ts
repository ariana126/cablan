import { describe, expect, it, vi } from 'vitest';

import { CONFLICT } from '../../core/http/testing/record-has-dependents-problem';
import { PROBLEM } from '../../core/http/problem-details';
import { NETWORK } from '../../core/products/testing/classification-fixtures';
import { AttributeOrder, AttributeOrderSection } from './attribute-order-section';
import { NO_CONTENT, render, settle, squeeze } from './testing/render';
import { answerProductChanges, UNCONFIRMED } from './testing/unconfirmed-change';

const FAMILY_URL = { method: 'PATCH', url: '/api/product-families/network' };

async function setUp(order: AttributeOrder = 'tree') {
  const rendered = render(AttributeOrderSection, { inputs: { family: NETWORK, order } });
  await rendered.fixture.whenStable();
  const saved = vi.fn();
  rendered.fixture.componentInstance.saved.subscribe(saved);
  return {
    ...rendered,
    saved,
    names: () =>
      Array.from(rendered.root.querySelectorAll('.order__name')).map((name) =>
        squeeze(name.textContent),
      ),
  };
}

describe('AttributeOrderSection', () => {
  it('is a region named by its order', async () => {
    const { root } = await setUp();

    const region = root.querySelector('section');
    const labelledBy = region?.getAttribute('aria-labelledby') ?? '';
    expect(squeeze(root.querySelector(`#${labelledBy}`)?.textContent)).toBe('ترتیب در درخت');
  });

  it('moves an attribute a step, keeping focus on it, and saves the whole order', async () => {
    const { press, names, httpMock, saved, fixture, findButton, root } = await setUp();
    document.body.append(root);

    expect(findButton('بالا بردن جنس هادی')?.disabled).toBe(true);
    expect(findButton('پایین بردن مارک')?.disabled).toBe(true);
    await press('بالا بردن نوع کابل');
    await fixture.whenStable();

    expect(names()).toEqual(['جنس هادی', 'نوع کابل', 'مقطع هادی', 'مارک']);
    expect(document.activeElement).toBe(findButton('بالا بردن نوع کابل'));
    expect(root.textContent).toContain('تغییرات ذخیره نشده');

    await press('بالا بردن نوع کابل');
    await fixture.whenStable();
    expect(document.activeElement).toBe(findButton('پایین بردن نوع کابل'));

    await press('ذخیره ترتیب');
    const request = httpMock.expectOne(FAMILY_URL);
    expect(request.request.body).toEqual({ treeOrder: ['type', 'conductor', 'section', 'brand'] });
    request.flush(null, NO_CONTENT);
    await settle();
    expect(saved).toHaveBeenCalledTimes(1);
    root.remove();
  });

  it('saves the order of names apart from the tree’s, and takes nothing off there', async () => {
    const { press, names, httpMock, root, fixture } = await setUp('name');

    expect(names()).toEqual(['نوع کابل', 'جنس هادی', 'مقطع هادی', 'مارک']);
    expect(root.querySelector('[aria-label^="برداشتن ویژگی"]')).toBeNull();
    await press('پایین بردن نوع کابل');
    await fixture.whenStable();
    await press('ذخیره ترتیب');

    expect(httpMock.expectOne(FAMILY_URL).request.body).toEqual({
      nameOrder: ['conductor', 'type', 'section', 'brand'],
    });
  });

  it('sends nothing while the order is the saved one', async () => {
    const { press, httpMock } = await setUp();

    await press('ذخیره ترتیب');

    httpMock.verify();
  });

  it('keeps the moved order when the change is declined, and when it is refused', async () => {
    const { press, names, httpMock, fixture, alert, saved } = await setUp();
    answerProductChanges(false);
    const moved = ['مقطع هادی', 'جنس هادی', 'نوع کابل', 'مارک'];
    await press('بالا بردن مقطع هادی');
    await fixture.whenStable();

    await press('ذخیره ترتیب');
    httpMock.expectOne(FAMILY_URL).flush(UNCONFIRMED, CONFLICT);
    await settle();
    await fixture.whenStable();
    expect(names()).toEqual(moved);
    expect(alert()).toBe('');

    await press('ذخیره ترتیب');
    httpMock
      .expectOne(FAMILY_URL)
      .flush(
        { type: PROBLEM.productFamilyStructureIncomplete, branches: ['0.60 › CCA'] },
        CONFLICT,
      );
    await settle();
    await fixture.whenStable();
    expect(alert()).toContain('«0.60 › CCA»');
    expect(names()).toEqual(moved);
    expect(saved).not.toHaveBeenCalled();
  });

  it('keeps the moved order over a reload that leaves the saved one as it was', async () => {
    const { press, names, fixture } = await setUp();
    await press('بالا بردن مقطع هادی');

    fixture.componentRef.setInput('family', { ...NETWORK, attributes: [...NETWORK.attributes] });
    await fixture.whenStable();
    expect(names()[0]).toBe('مقطع هادی');

    fixture.componentRef.setInput('family', {
      ...NETWORK,
      attributes: NETWORK.attributes.slice(0, 2),
    });
    await fixture.whenStable();
    expect(names()).toEqual(['جنس هادی', 'مقطع هادی']);
  });

  it('asks for an attribute to be taken off the family', async () => {
    const { press, fixture } = await setUp();
    const remove = vi.fn();
    fixture.componentInstance.remove.subscribe(remove);

    await press('برداشتن ویژگی مارک');

    expect(remove).toHaveBeenCalledWith({ id: 'brand', name: 'مارک' });
  });
});
