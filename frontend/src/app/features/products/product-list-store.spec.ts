import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';

import { SessionStore } from '../../core/identity/session-store';
import { fakeAccessToken } from '../../core/identity/testing/fake-access-token';
import { ALL_PRODUCTS, UNCLASSIFIED_PRODUCTS } from '../../core/products/product-list';
import { aProduct } from '../../core/products/testing/classification-fixtures';
import { ProductListStore } from './product-list-store';

const NET = { kind: 'folder', folderId: 'net' } as const;

describe('ProductListStore', () => {
  beforeEach(() => localStorage.clear());

  const setUp = () => {
    const session = TestBed.inject(SessionStore);
    session.store(fakeAccessToken());
    return { session, sut: TestBed.inject(ProductListStore) };
  };

  it('starts at the root, sorted by code, nothing searched or filtered', () => {
    expect(setUp().sut.state()).toMatchObject({
      branch: ALL_PRODUCTS,
      query: '',
      scope: 'branch',
      filters: {},
      sort: { active: 'fullCode', direction: 'asc' },
      page: 0,
      pageSize: 25,
    });
  });

  it('starts every narrowing of the list on its first page, and lifts the mark', () => {
    const { sut } = setUp();
    const narrowings = [
      () => sut.chooseBranch(NET),
      () => sut.search('UTP'),
      () => sut.lookIn('all'),
      () => sut.filter('conductor', ['cu']),
      () => sut.clearRestrictions(),
    ];
    for (const narrow of narrowings) {
      sut.markEdited('p1');
      sut.goTo(3, 25);
      narrow();
      expect(sut.state()).toMatchObject({ page: 0, mark: undefined });
    }
  });

  it('searches the new branch once another is chosen', () => {
    const { sut } = setUp();
    sut.lookIn('all');
    sut.chooseBranch(UNCLASSIFIED_PRODUCTS);

    expect(sut.state().scope).toBe('branch');
  });

  it('lifts a filter left without a value', () => {
    const { sut } = setUp();
    sut.filter('conductor', ['cu']);
    sut.filter('conductor', []);

    expect(sut.state().filters).toEqual({});
  });

  it('reveals a product just registered: its folder, unsearched and unfiltered, on its page', () => {
    const { sut } = setUp();
    sut.search('UTP');
    sut.filter('conductor', ['cu']);
    sut.leave({ scrollTop: 400, page: 2 });
    sut.reveal(aProduct({ id: 'new', folderId: 'net' }));

    expect(sut.state()).toMatchObject({
      branch: NET,
      revealedFolder: 'net',
      query: '',
      filters: {},
      page: { of: 'new', otherwise: 0 },
      mark: { productId: 'new', change: 'registered' },
      scrollTop: undefined,
    });
  });

  it('reveals a temporary product among the unclassified ones (issue #152)', () => {
    const { sut } = setUp();
    sut.chooseBranch(NET);
    sut.reveal(aProduct({ id: 'new', folderId: null }));

    expect(sut.state()).toMatchObject({
      branch: UNCLASSIFIED_PRODUCTS,
      revealedFolder: undefined,
      page: { of: 'new', otherwise: 0 },
      mark: { productId: 'new', change: 'registered' },
    });
  });

  it('leaves the mark behind with the page, and keeps the page a product was on', () => {
    const { sut } = setUp();
    sut.markEdited('p1');
    sut.leave({ scrollTop: 400, page: 2 });

    expect(sut.state()).toMatchObject({ mark: undefined, page: 2, scrollTop: 400 });
  });

  it('marks a product edited on its own page, which the list was left for', () => {
    const { sut } = setUp();
    sut.leave({ scrollTop: 400, page: 2 });
    sut.markEdited('p1');

    expect(sut.state()).toMatchObject({
      mark: { productId: 'p1', change: 'edited' },
      page: { of: 'p1', otherwise: 2 },
    });
  });

  it('forgets everything once another session starts', () => {
    const { session, sut } = setUp();
    sut.chooseBranch(NET);
    sut.search('UTP');
    sut.leave({ scrollTop: 400, page: 2 });

    session.clear();
    session.store(fakeAccessToken({ subject: 'someone-else' }));

    expect(sut.state()).toMatchObject({ branch: ALL_PRODUCTS, query: '', scrollTop: undefined });
  });
});
