import { describe, expect, it } from 'vitest';

import { PROBLEM } from '../../core/http/problem-details';
import { ATTRIBUTES } from '../../core/products/testing/classification-fixtures';
import { FamilyFormDialog } from './family-form-dialog';
import { render, settle, squeeze } from './testing/render';

async function setUp() {
  const rendered = render(FamilyFormDialog, { dialogData: { attributes: ATTRIBUTES } });
  await rendered.fixture.whenStable();
  return {
    ...rendered,
    async add(attribute: string) {
      await (await rendered.select('افزودن ویژگی')).clickOptions({ text: attribute });
    },
    chosen: () =>
      Array.from(rendered.root.querySelectorAll('.attributes__name')).map((name) =>
        squeeze(name.textContent),
      ),
  };
}

describe('FamilyFormDialog', () => {
  it('lists the attributes in the order chosen, offers each once and clears the select', async () => {
    const { add, chosen, select } = await setUp();

    await add('جنس هادی');
    await add('مارک');

    expect(chosen()).toEqual(['جنس هادی', 'مارک']);
    const adding = await select('افزودن ویژگی');
    expect(await adding.getValueText()).toBe('');
    await adding.open();
    const options = await adding.getOptions();
    expect(await Promise.all(options.map((option) => option.getText()))).toEqual([
      'مقطع هادی',
      'نوع کابل',
      'نوع بسته بندی',
    ]);
  });

  it('takes an attribute off the list', async () => {
    const { add, chosen, press, fixture } = await setUp();
    await add('جنس هادی');
    await add('مارک');

    await press('برداشتن جنس هادی');
    await fixture.whenStable();

    expect(chosen()).toEqual(['مارک']);
  });

  it('takes the attribute chosen last again after it was taken off', async () => {
    const { add, chosen, press, fixture } = await setUp();
    await add('جنس هادی');
    await press('برداشتن جنس هادی');
    await fixture.whenStable();

    await add('جنس هادی');

    expect(chosen()).toEqual(['جنس هادی']);
  });

  it('registers the family and closes with its id', async () => {
    const { add, type, submit, httpMock, close } = await setUp();
    type('نام خانواده', ' کابل آنتن ');
    await add('مقطع هادی');
    await add('جنس هادی');

    await submit();
    const request = httpMock.expectOne({ method: 'POST', url: '/api/product-families' });
    expect(request.request.body).toEqual({
      name: 'کابل آنتن',
      attributeIds: ['section', 'conductor'],
    });
    request.flush({ id: 'antenna' });
    await settle();

    expect(close).toHaveBeenCalledWith('antenna');
  });

  it('refuses a family without a name or attributes, sending nothing', async () => {
    const { submit, root, alert, fixture, httpMock } = await setUp();

    await submit();
    await fixture.whenStable();

    expect(squeeze(root.querySelector('mat-error')?.textContent)).toBe('نام را وارد کنید.');
    expect(alert()).toContain('دست‌کم یک ویژگی');
    httpMock.verify();
  });

  it('sends the family again after a failure, with nothing edited', async () => {
    const { add, type, submit, httpMock, close } = await setUp();
    type('نام خانواده', 'کابل آنتن');
    await add('جنس هادی');
    const url = { method: 'POST', url: '/api/product-families' };

    await submit();
    httpMock.expectOne(url).error(new ProgressEvent('error'));
    await settle();
    await submit();
    httpMock.expectOne(url).flush({ id: 'antenna' });
    await settle();

    expect(close).toHaveBeenCalledWith('antenna');
  });

  it('keeps what was entered when the name is taken', async () => {
    const { add, type, submit, httpMock, close, alert, chosen, fixture } = await setUp();
    type('نام خانواده', 'کابل شبکه');
    await add('جنس هادی');

    await submit();
    httpMock
      .expectOne({ method: 'POST', url: '/api/product-families' })
      .flush(
        { type: PROBLEM.productFamilyNameTaken, name: 'کابل شبکه' },
        { status: 409, statusText: 'Conflict' },
      );
    await settle();
    await fixture.whenStable();

    expect(alert()).toContain('خانواده دیگری با نام «کابل شبکه» ثبت شده است.');
    expect(chosen()).toEqual(['جنس هادی']);
    expect(close).not.toHaveBeenCalled();
  });
});
