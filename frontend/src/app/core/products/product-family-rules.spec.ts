import { describe, expect, it } from 'vitest';

import { AppProductFamily } from './product-families-gateway';
import {
  automaticProductName,
  branchesOf,
  keptChoices,
  ownBranchesOf,
  valueCoverage,
  valuesAllowedIn,
} from './product-family-rules';
import { NETWORK } from './testing/classification-fixtures';

const names = (values: readonly { name: string }[]) => values.map(({ name }) => name);

/** `NETWORK` with the lists of one attribute replaced. */
const withLists = (
  attributeId: string,
  lists: AppProductFamily['allowedValues'],
): AppProductFamily => ({
  ...NETWORK,
  allowedValues: [
    ...NETWORK.allowedValues.filter((list) => list.attributeId !== attributeId),
    ...lists,
  ],
});

describe('valuesAllowedIn', () => {
  it("takes the branch's own list before the one of all branches", () => {
    expect(names(valuesAllowedIn(NETWORK, 'section', ['cca']))).toEqual(['0.52', '0.60']);
    expect(names(valuesAllowedIn(NETWORK, 'type', ['cca', 's52']))).toEqual(['ساده', 'ترکیبی']);
  });

  it('allows nothing where neither list exists', () => {
    expect(valuesAllowedIn(withLists('type', []), 'type', ['cu', 's52'])).toEqual([]);
  });

  it('lets an empty list of its own close a branch', () => {
    const closed = withLists('type', [
      ...NETWORK.allowedValues.filter((list) => list.attributeId === 'type'),
      { attributeId: 'type', branch: ['cu', 's45'], values: [] },
    ]);

    expect(valuesAllowedIn(closed, 'type', ['cu', 's45'])).toEqual([]);
    expect(names(valuesAllowedIn(closed, 'type', ['cu', 's52']))).toEqual(['ساده', 'ترکیبی']);
  });
});

describe('keptChoices', () => {
  it('keeps later choices the changed branch still allows', () => {
    expect(keptChoices(NETWORK, ['cca', 's52', 'simple', 'legrand'])).toEqual([
      'cca',
      's52',
      'simple',
      'legrand',
    ]);
  });

  it('clears the first choice the branch does not allow, and those after it', () => {
    expect(keptChoices(NETWORK, ['cca', 's45', 'simple', 'legrand'])).toEqual(['cca', '', '', '']);
  });

  it('answers one choice per attribute, whatever it is given', () => {
    expect(keptChoices(NETWORK, ['cu'])).toEqual(['cu', '', '', '']);
  });
});

describe('automaticProductName', () => {
  it('starts with the family, then the shown values in name order', () => {
    expect(automaticProductName(NETWORK, ['cu', 's52', 'combined', 'legrand'])).toBe(
      'کابل شبکه ترکیبی مس 0.52 Legrand',
    );
  });

  it('leaves out a value that is not shown in the name', () => {
    expect(automaticProductName(NETWORK, ['cu', 's52', 'simple', 'legrand'])).toBe(
      'کابل شبکه مس 0.52 Legrand',
    );
  });

  it('names what is chosen so far', () => {
    expect(automaticProductName(NETWORK, ['cu', '', '', ''])).toBe('کابل شبکه مس');
  });
});

describe('branchesOf', () => {
  it('lists the allowed choices of the attributes before one, in tree order', () => {
    expect(branchesOf(NETWORK, 'type').branches).toEqual([
      { valueIds: ['cu', 's45'], label: 'مس › 0.45' },
      { valueIds: ['cu', 's52'], label: 'مس › 0.52' },
      { valueIds: ['cca', 's52'], label: 'CCA › 0.52' },
      { valueIds: ['cca', 's60'], label: 'CCA › 0.60' },
    ]);
  });

  it('has none for the first attribute', () => {
    expect(branchesOf(NETWORK, 'conductor')).toEqual({ branches: [], more: false });
  });

  it('stops at the limit, saying there are more, and narrows by a search', () => {
    expect(branchesOf(NETWORK, 'type', { limit: 2 })).toMatchObject({
      branches: [{ label: 'مس › 0.45' }, { label: 'مس › 0.52' }],
      more: true,
    });
    expect(branchesOf(NETWORK, 'type', { limit: 2, search: 'cca' })).toMatchObject({
      branches: [{ label: 'CCA › 0.52' }, { label: 'CCA › 0.60' }],
      more: false,
    });
  });
});

describe('ownBranchesOf', () => {
  it('lists the branches with a list of their own', () => {
    expect(ownBranchesOf(NETWORK, 'section')).toEqual([
      { valueIds: ['cu'], label: 'مس' },
      { valueIds: ['cca'], label: 'CCA' },
    ]);
    expect(ownBranchesOf(NETWORK, 'type')).toEqual([]);
  });
});

describe('valueCoverage', () => {
  it('is complete when every branch allows something', () => {
    expect(valueCoverage(NETWORK, 'section')).toEqual({ kind: 'complete' });
  });

  it('is empty when no list of the attribute holds a value', () => {
    expect(valueCoverage(withLists('brand', []), 'brand')).toEqual({ kind: 'none' });
  });

  it('names a branch closed by an empty list of its own', () => {
    const closed = withLists('type', [
      ...NETWORK.allowedValues.filter((list) => list.attributeId === 'type'),
      { attributeId: 'type', branch: ['cca', 's60'], values: [] },
    ]);

    expect(valueCoverage(closed, 'type')).toEqual({
      kind: 'partial',
      missingIn: { valueIds: ['cca', 's60'], label: 'CCA › 0.60' },
    });
  });

  it('passes over an empty list of a branch no product can reach', () => {
    const unreachable = withLists('type', [
      ...NETWORK.allowedValues.filter((list) => list.attributeId === 'type'),
      { attributeId: 'type', branch: ['cu', 's60'], values: [] },
    ]);

    expect(valueCoverage(unreachable, 'type')).toEqual({ kind: 'complete' });
  });

  it('names a branch left without a value', () => {
    const onlyCopper = withLists(
      'section',
      NETWORK.allowedValues.filter((list) => list.branch?.[0] === 'cu'),
    );

    expect(valueCoverage(onlyCopper, 'section')).toEqual({
      kind: 'partial',
      missingIn: { valueIds: ['cca'], label: 'CCA' },
    });
  });
});
