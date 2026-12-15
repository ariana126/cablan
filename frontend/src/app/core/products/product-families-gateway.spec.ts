import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { ProductFamiliesGateway } from './product-families-gateway';
import { NETWORK } from './testing/classification-fixtures';

const NO_CONTENT = { status: 204, statusText: 'No Content' } as const;

describe('ProductFamiliesGateway', () => {
  let gateway: ProductFamiliesGateway;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    gateway = TestBed.inject(ProductFamiliesGateway);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpMock.verify());

  it('lists the families, defaulting what is missing', () => {
    let families: unknown;
    gateway.list().subscribe((value) => (families = value));

    httpMock.expectOne({ method: 'GET', url: '/api/product-families' }).flush([NETWORK, {}]);

    expect(families).toEqual([
      NETWORK,
      { id: '', name: '', productCount: 0, attributes: [], nameOrder: [], allowedValues: [] },
    ]);
  });

  it('registers a family of attributes in tree order, answering its id', () => {
    let id: unknown;
    gateway
      .register({ name: 'کابل کواکسیال', attributeIds: ['a1', 'a2'] })
      .subscribe((value) => (id = value));

    const request = httpMock.expectOne({ method: 'POST', url: '/api/product-families' });
    expect(request.request.body).toEqual({ name: 'کابل کواکسیال', attributeIds: ['a1', 'a2'] });
    request.flush({ id: 'f1' });

    expect(id).toBe('f1');
  });

  it('sends a structure change with `confirmed` only once it is', () => {
    gateway.update('f1', { treeOrder: ['a2', 'a1'] }, false).subscribe();
    gateway.update('f1', { treeOrder: ['a2', 'a1'] }, true).subscribe();

    const [first, second] = httpMock.match({ method: 'PATCH', url: '/api/product-families/f1' });
    expect(first.request.body).toEqual({ treeOrder: ['a2', 'a1'] });
    expect(second.request.body).toEqual({ treeOrder: ['a2', 'a1'], confirmed: true });
    first.flush(null, NO_CONTENT);
    second.flush(null, NO_CONTENT);
  });

  it('replaces the allowed values of a branch, `null` dropping its own list', () => {
    gateway
      .setAllowedValues('f1', { attributeId: 'a2', branch: ['v1'], values: null }, true)
      .subscribe();

    const request = httpMock.expectOne({
      method: 'PUT',
      url: '/api/product-families/f1/allowed-values',
    });
    expect(request.request.body).toEqual({
      attributeId: 'a2',
      branch: ['v1'],
      values: null,
      confirmed: true,
    });
    request.flush(null, NO_CONTENT);
  });

  it('adds and removes an attribute, and deletes a family', () => {
    const addition = {
      attributeId: 'a3',
      position: 1,
      values: [{ valueId: 'v3', showInName: false }],
      productValues: [{ productId: 'p1', valueId: 'v3' }],
    };
    gateway.addAttribute('f1', addition, false).subscribe();
    gateway.removeAttribute('f1', 'a3').subscribe();
    gateway.delete('f1').subscribe();

    const added = httpMock.expectOne({
      method: 'POST',
      url: '/api/product-families/f1/attributes',
    });
    expect(added.request.body).toEqual(addition);
    added.flush(null, NO_CONTENT);
    httpMock
      .expectOne({ method: 'DELETE', url: '/api/product-families/f1/attributes/a3' })
      .flush(null, NO_CONTENT);
    httpMock
      .expectOne({ method: 'DELETE', url: '/api/product-families/f1' })
      .flush(null, NO_CONTENT);
  });
});
