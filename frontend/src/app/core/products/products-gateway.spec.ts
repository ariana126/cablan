import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { ProductsGateway } from './products-gateway';

describe('ProductsGateway', () => {
  let gateway: ProductsGateway;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });

    gateway = TestBed.inject(ProductsGateway);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('lists every registered product, with its naming, place and codes', () => {
    let products: unknown;
    gateway.list().subscribe((value) => (products = value));

    httpMock.expectOne({ method: 'GET', url: '/api/products' }).flush([
      {
        id: '1',
        name: 'ویجت',
        naming: 'manual',
        code: '07',
        folderId: 'f1',
        fullName: 'شبکه ویجت',
        fullCode: '02/07',
        familyId: 'family-1',
        familyName: 'شبکه',
        attributes: [
          { attributeId: 'a1', attributeName: 'جنس هادی', valueId: 'v1', valueName: 'مس' },
        ],
      },
    ]);

    expect(products).toEqual([
      {
        id: '1',
        name: 'ویجت',
        naming: 'manual',
        code: '07',
        folderId: 'f1',
        fullName: 'شبکه ویجت',
        fullCode: '02/07',
        familyId: 'family-1',
        familyName: 'شبکه',
        attributes: [
          { attributeId: 'a1', attributeName: 'جنس هادی', valueId: 'v1', valueName: 'مس' },
        ],
      },
    ]);
  });

  it('defaults missing fields on a list item — a product with no naming is named automatically', () => {
    let products: unknown;
    gateway.list().subscribe((value) => (products = value));

    httpMock.expectOne({ method: 'GET', url: '/api/products' }).flush([{}]);

    expect(products).toEqual([
      {
        id: '',
        name: '',
        naming: 'automatic',
        code: null,
        folderId: null,
        fullName: '',
        fullCode: null,
        familyId: null,
        familyName: null,
        attributes: [],
      },
    ]);
  });

  it('keeps a product from before the tree, with no code yet, findable by its own name', () => {
    let products: unknown;
    gateway.list().subscribe((value) => (products = value));

    httpMock
      .expectOne('/api/products')
      .flush([{ id: '1', name: 'کابل NYY', code: null, fullCode: null }]);

    expect(products).toEqual([
      {
        id: '1',
        name: 'کابل NYY',
        naming: 'automatic',
        code: null,
        folderId: null,
        fullName: 'کابل NYY',
        fullCode: null,
        familyId: null,
        familyName: null,
        attributes: [],
      },
    ]);
  });

  it('registers a product of a family with a value per attribute, answering it', () => {
    let registered: unknown;
    const product = {
      familyId: 'family-1',
      values: [{ attributeId: 'a1', valueId: 'v1' }],
      naming: 'automatic' as const,
    };
    gateway.register(product).subscribe((value) => (registered = value));

    const request = httpMock.expectOne({ method: 'POST', url: '/api/products' });
    expect(request.request.body).toEqual(product);
    request.flush(
      { id: '1', naming: 'automatic', familyId: 'family-1', fullName: 'شبکه مس' },
      { status: 201, statusText: 'Created' },
    );

    expect(registered).toMatchObject({ id: '1', familyId: 'family-1', fullName: 'شبکه مس' });
  });

  it('edits an existing product', () => {
    let completed = false;
    gateway
      .update('1', { naming: 'manual', name: 'ویجت جدید', code: '08' })
      .subscribe(() => (completed = true));

    const request = httpMock.expectOne({ method: 'PATCH', url: '/api/products/1' });
    expect(request.request.body).toEqual({ naming: 'manual', name: 'ویجت جدید', code: '08' });
    request.flush(null, { status: 204, statusText: 'No Content' });

    expect(completed).toBe(true);
  });

  it('classifies a product without a family, answering it as it became', () => {
    let classified: unknown;
    const classification = {
      familyId: 'family-1',
      values: [{ attributeId: 'a1', valueId: 'v1' }],
      naming: 'automatic' as const,
    };
    gateway.classify('1', classification).subscribe((value) => (classified = value));

    const request = httpMock.expectOne({ method: 'POST', url: '/api/products/1/classification' });
    expect(request.request.body).toEqual(classification);
    request.flush({ id: '1', familyId: 'family-1', fullName: 'شبکه مس', fullCode: '01/01/01' });

    expect(classified).toMatchObject({ id: '1', familyId: 'family-1', fullName: 'شبکه مس' });
  });

  it('deletes a product', () => {
    let completed = false;
    gateway.delete('1').subscribe(() => (completed = true));

    httpMock
      .expectOne({ method: 'DELETE', url: '/api/products/1' })
      .flush(null, { status: 204, statusText: 'No Content' });

    expect(completed).toBe(true);
  });
});
