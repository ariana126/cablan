import { describe, expect, it } from 'vitest';

import { AllowedValueList } from './allowed-value-list';
import { render } from './testing/render';

const VALUES = [
  { id: 'cu', name: 'مس' },
  { id: 'cca', name: 'CCA' },
];

function setUp(allowed: { valueId: string; showInName: boolean }[]) {
  const rendered = render(AllowedValueList, { inputs: { values: VALUES, allowed } });
  return {
    ...rendered,
    allowed: () => rendered.fixture.componentInstance.allowed(),
  };
}

describe('AllowedValueList', () => {
  it('asks about names only beside an allowed value', async () => {
    const { checkboxLabels, checkbox } = setUp([{ valueId: 'cca', showInName: false }]);

    expect(await checkboxLabels()).toEqual(['مس', 'CCA', 'نمایش CCA در نام']);
    expect(await (await checkbox('CCA')).isChecked()).toBe(true);
    expect(await (await checkbox('نمایش CCA در نام')).isChecked()).toBe(false);
  });

  it('shows a value just allowed in names, in the attribute’s own order', async () => {
    const { checkbox, allowed } = setUp([{ valueId: 'cca', showInName: false }]);

    await (await checkbox('مس')).check();

    expect(allowed()).toEqual([
      { valueId: 'cu', showInName: true },
      { valueId: 'cca', showInName: false },
    ]);
  });

  it('keeps a value out of names, and drops one no longer allowed', async () => {
    const { checkbox, allowed } = setUp([{ valueId: 'cu', showInName: true }]);

    await (await checkbox('نمایش مس در نام')).uncheck();
    expect(allowed()).toEqual([{ valueId: 'cu', showInName: false }]);

    await (await checkbox('مس')).uncheck();
    expect(allowed()).toEqual([]);
  });
});
