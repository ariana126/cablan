import { describe, expect, it, vi } from 'vitest';

import {
  CONFLICT,
  recordHasDependentsBody,
} from '../../core/http/testing/record-has-dependents-problem';
import { AppProductFamily } from '../../core/products/product-families-gateway';
import { ATTRIBUTES, NETWORK } from '../../core/products/testing/classification-fixtures';
import { AllowedValuesSection } from './allowed-values-section';
import { NameDialog } from './name-dialog';
import { NO_CONTENT, render, settle, squeeze } from './testing/render';
import { answerDialogs, answerProductChanges, UNCONFIRMED } from './testing/unconfirmed-change';

const LIST_URL = { method: 'PUT', url: '/api/product-families/network/allowed-values' };

const withoutLists = (...attributeIds: string[]): AppProductFamily => ({
  ...NETWORK,
  allowedValues: NETWORK.allowedValues.filter(
    ({ attributeId }) => !attributeIds.includes(attributeId),
  ),
});

async function setUp(family: AppProductFamily = NETWORK) {
  const rendered = render(AllowedValuesSection, { inputs: { family, attributes: ATTRIBUTES } });
  await rendered.fixture.whenStable();
  const saved = vi.fn();
  rendered.fixture.componentInstance.saved.subscribe(saved);
  return {
    ...rendered,
    saved,
    async look(attribute: string, branch?: string) {
      await (await rendered.select('ویژگی')).clickOptions({ text: attribute });
      if (branch !== undefined) {
        await (await rendered.select('شاخه')).clickOptions({ text: branch });
      }
    },
    async options(label: string) {
      const select = await rendered.select(label);
      await select.open();
      const options = await select.getOptions();
      const texts = await Promise.all(options.map((option) => option.getText()));
      await select.close();
      return texts;
    },
  };
}

describe('AllowedValuesSection', () => {
  it('opens on the first attribute in all branches, with its list ticked', async () => {
    const { select, checkbox, options } = await setUp();

    expect(await (await select('ویژگی')).getValueText()).toBe('جنس هادی');
    expect(await (await select('شاخه')).getValueText()).toBe('همه شاخه‌ها');
    expect(await options('شاخه')).toEqual(['همه شاخه‌ها']);
    expect(await (await checkbox('مس')).isChecked()).toBe(true);
  });

  it('saves one branch’s list, leaving the others', async () => {
    const { look, options, checkbox, press, httpMock, saved } = await setUp();
    await look('مقطع هادی', 'مس');

    expect(await options('شاخه')).toEqual(['همه شاخه‌ها', 'مس', 'CCA']);
    await (await checkbox('0.45')).uncheck();
    await (await checkbox('0.60')).check();
    await (await checkbox('نمایش 0.60 در نام')).uncheck();
    await press('ذخیره مقادیر');

    const request = httpMock.expectOne(LIST_URL);
    expect(request.request.body).toEqual({
      attributeId: 'section',
      branch: ['cu'],
      values: [
        { valueId: 's52', showInName: true },
        { valueId: 's60', showInName: false },
      ],
    });
    request.flush(null, NO_CONTENT);
    await settle();
    expect(saved).toHaveBeenCalledTimes(1);
  });

  it('saves the list of all branches with no branch', async () => {
    const { checkbox, press, httpMock } = await setUp();
    await (await checkbox('CCA')).uncheck();

    await press('ذخیره مقادیر');

    expect(httpMock.expectOne(LIST_URL).request.body).toEqual({
      attributeId: 'conductor',
      branch: null,
      values: [{ valueId: 'cu', showInName: true }],
    });
  });

  it('sends nothing while the list is the saved one, whatever was ticked and unticked', async () => {
    const { checkbox, press, httpMock } = await setUp();
    await (await checkbox('مس')).uncheck();
    await (await checkbox('مس')).check();

    await press('ذخیره مقادیر');

    httpMock.verify();
  });

  it('keeps a tick in a branch when the family and the attributes are read again', async () => {
    const { fixture, look, checkbox, press, httpMock } = await setUp();
    await look('مقطع هادی', 'مس');
    await (await checkbox('0.45')).uncheck();

    fixture.componentRef.setInput('family', structuredClone(NETWORK));
    fixture.componentRef.setInput('attributes', structuredClone(ATTRIBUTES));
    await fixture.whenStable();

    expect(await (await checkbox('0.45')).isChecked()).toBe(false);
    await press('ذخیره مقادیر');
    expect(httpMock.expectOne(LIST_URL).request.body).toMatchObject({
      branch: ['cu'],
      values: [{ valueId: 's52' }],
    });
  });

  it('keeps what was ticked while another attribute is looked at, and says it is unsaved', async () => {
    const { look, checkbox, root } = await setUp();
    await (await checkbox('CCA')).uncheck();

    await look('مارک');
    expect(squeeze(root.querySelector('[role="status"]')?.textContent)).toBe(
      'ذخیره نشده: «جنس هادی» (همه شاخه‌ها)',
    );

    await look('جنس هادی');
    expect(await (await checkbox('CCA')).isChecked()).toBe(false);
  });

  it('keeps what was ticked when the save is refused, and names the products using the value', async () => {
    const { checkbox, press, httpMock, fixture, alert, saved } = await setUp();
    await (await checkbox('مس')).uncheck();

    await press('ذخیره مقادیر');
    httpMock
      .expectOne(LIST_URL)
      .flush(
        recordHasDependentsBody(
          [{ kind: 'product', count: 1, names: ['کابل شبکه مس 0.52 Legrand'] }],
          'ProductAttributeValue',
        ),
        CONFLICT,
      );
    await settle();
    await fixture.whenStable();

    expect(alert()).toContain('کابل شبکه مس 0.52 Legrand');
    expect(await (await checkbox('مس')).isChecked()).toBe(false);
    expect(saved).not.toHaveBeenCalled();
  });

  it('asks before a list that renames products is saved, and keeps it when declined', async () => {
    const { checkbox, press, httpMock, saved } = await setUp();
    answerProductChanges(false);
    await (await checkbox('نمایش مس در نام')).uncheck();

    await press('ذخیره مقادیر');
    httpMock.expectOne(LIST_URL).flush(UNCONFIRMED, CONFLICT);
    await settle();

    expect(saved).not.toHaveBeenCalled();
    expect(await (await checkbox('نمایش مس در نام')).isChecked()).toBe(false);
    httpMock.verify();
  });

  it('says a branch without its own list follows all branches', async () => {
    const { look, root, checkbox } = await setUp();

    await look('نوع کابل', 'مس › 0.45');

    expect(root.textContent).toContain('از «همه شاخه‌ها» پیروی می‌کند');
    expect(await (await checkbox('ساده')).isChecked()).toBe(true);
  });

  it('lists the branches with a list of their own, opens one, and drops one', async () => {
    const { look, root, press, select, httpMock, saved, fixture } = await setUp();
    await look('مقطع هادی');

    expect(
      Array.from(root.querySelectorAll('.own__name')).map((name) => squeeze(name.textContent)),
    ).toEqual(['مس', 'CCA']);
    await press('نمایش مقادیر شاخه CCA');
    await fixture.whenStable();
    expect(await (await select('شاخه')).getValueText()).toBe('CCA');

    await press('پیروی شاخه CCA از فهرست همه شاخه‌ها');
    const request = httpMock.expectOne(LIST_URL);
    expect(request.request.body).toEqual({
      attributeId: 'section',
      branch: ['cca'],
      values: null,
    });
    request.flush(null, NO_CONTENT);
    await settle();
    expect(saved).toHaveBeenCalledTimes(1);
  });

  it('points out an attribute without values, and a branch left without one', async () => {
    const family = withoutLists('brand', 'section');
    const { root, press, select, fixture } = await setUp({
      ...family,
      allowedValues: [
        ...family.allowedValues,
        NETWORK.allowedValues.find(({ branch }) => branch?.[0] === 'cu')!,
      ],
    });

    expect(
      Array.from(root.querySelectorAll('.gaps__list li > span')).map((gap) =>
        squeeze(gap.textContent),
      ),
    ).toEqual(['«مقطع هادی»: بدون مقدار مجاز در شاخه CCA', '«مارک»: بدون مقدار مجاز']);

    await press('تعیین مقادیر مقطع هادی');
    await fixture.whenStable();
    expect(await (await select('ویژگی')).getValueText()).toBe('مقطع هادی');
    expect(await (await select('شاخه')).getValueText()).toBe('CCA');
  });

  it('points out nothing once every branch has values', async () => {
    const { root } = await setUp();

    expect(root.querySelector('.gaps')).toBeNull();
  });

  it('ticks a value added from here', async () => {
    const { press, saved, checkbox, fixture } = await setUp();
    const open = answerDialogs(new Map([[NameDialog, { answer: 'al' }]]));

    await press('مقدار جدید برای جنس هادی');
    expect(open).toHaveBeenCalledTimes(1);
    expect(saved).toHaveBeenCalledTimes(1);

    // What the page does on `saved`: the attribute comes back with its new value.
    fixture.componentRef.setInput(
      'attributes',
      ATTRIBUTES.map((attribute) =>
        attribute.id === 'conductor'
          ? { ...attribute, values: [...attribute.values, { id: 'al', name: 'آلومینیوم' }] }
          : attribute,
      ),
    );
    await fixture.whenStable();
    expect(await (await checkbox('آلومینیوم')).isChecked()).toBe(true);
  });

  it('offers a search when there are too many branches to list', async () => {
    const many = Array.from({ length: 120 }, (_, index) => ({
      valueId: `v${index}`,
      name: `مقدار ${index}`,
      showInName: true,
    }));
    const { look, type, options, fixture } = await setUp({
      ...NETWORK,
      allowedValues: [
        { attributeId: 'conductor', branch: null, values: many },
        ...withoutLists('conductor').allowedValues,
      ],
    });
    await look('مقطع هادی');

    expect(await options('شاخه')).not.toContain('مقدار 119');
    type('جستجوی شاخه', 'مقدار 119');
    await fixture.whenStable();
    expect(await options('شاخه')).toEqual(['همه شاخه‌ها', 'مقدار 119']);
  });
});
