import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { ProductAttributesGateway } from './product-attributes-gateway';

const NO_CONTENT = { status: 204, statusText: 'No Content' } as const;

describe('ProductAttributesGateway', () => {
  let gateway: ProductAttributesGateway;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    gateway = TestBed.inject(ProductAttributesGateway);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpMock.verify());

  it('lists the attributes with their values, defaulting what is missing', () => {
    let attributes: unknown;
    gateway.list().subscribe((value) => (attributes = value));

    httpMock
      .expectOne({ method: 'GET', url: '/api/product-attributes' })
      .flush([{ id: 'a1', name: 'جنس هادی', values: [{ id: 'v1', name: 'مس' }] }, {}]);

    expect(attributes).toEqual([
      { id: 'a1', name: 'جنس هادی', values: [{ id: 'v1', name: 'مس' }] },
      { id: '', name: '', values: [] },
    ]);
  });

  it('registers an attribute and a value of it, answering their ids', () => {
    const ids: string[] = [];
    gateway.register('مارک').subscribe((id) => ids.push(id));
    gateway.addValue('a1', 'مس').subscribe((id) => ids.push(id));

    const attribute = httpMock.expectOne({ method: 'POST', url: '/api/product-attributes' });
    expect(attribute.request.body).toEqual({ name: 'مارک' });
    attribute.flush({ id: 'a2' });
    const value = httpMock.expectOne({ method: 'POST', url: '/api/product-attributes/a1/values' });
    expect(value.request.body).toEqual({ name: 'مس' });
    value.flush({ id: 'v2' });

    expect(ids).toEqual(['a2', 'v2']);
  });

  it('renames a value, saying whether the change of its products is confirmed', () => {
    gateway.renameValue('a1', 'v1', 'مسی', false).subscribe();
    gateway.renameValue('a1', 'v1', 'مسی', true).subscribe();

    const [first, second] = httpMock.match({
      method: 'PATCH',
      url: '/api/product-attributes/a1/values/v1',
    });
    expect(first.request.body).toEqual({ name: 'مسی' });
    expect(second.request.body).toEqual({ name: 'مسی', confirmed: true });
    first.flush(null, NO_CONTENT);
    second.flush(null, NO_CONTENT);
  });

  it('renames and deletes an attribute, and deletes a value', () => {
    gateway.rename('a1', 'هادی').subscribe();
    gateway.delete('a1').subscribe();
    gateway.deleteValue('a1', 'v1').subscribe();

    const renamed = httpMock.expectOne({ method: 'PATCH', url: '/api/product-attributes/a1' });
    expect(renamed.request.body).toEqual({ name: 'هادی' });
    renamed.flush(null, NO_CONTENT);
    httpMock
      .expectOne({ method: 'DELETE', url: '/api/product-attributes/a1' })
      .flush(null, NO_CONTENT);
    httpMock
      .expectOne({ method: 'DELETE', url: '/api/product-attributes/a1/values/v1' })
      .flush(null, NO_CONTENT);
  });
});
