import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { ProductFoldersGateway } from './product-folders-gateway';

describe('ProductFoldersGateway', () => {
  let gateway: ProductFoldersGateway;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    gateway = TestBed.inject(ProductFoldersGateway);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('lists every folder of the product tree', () => {
    let folders: unknown;
    gateway.list().subscribe((value) => (folders = value));

    httpMock.expectOne({ method: 'GET', url: '/api/product-folders' }).flush([
      {
        id: 'f1',
        parentId: null,
        name: 'شبکه',
        code: '02',
        fullName: 'شبکه',
        fullCode: '02',
      },
      {
        id: 'f2',
        parentId: 'f1',
        name: 'UTP',
        code: '03',
        fullName: 'شبکه UTP',
        fullCode: '02/03',
      },
    ]);

    expect(folders).toEqual([
      { id: 'f1', parentId: null, name: 'شبکه', code: '02', fullName: 'شبکه', fullCode: '02' },
      {
        id: 'f2',
        parentId: 'f1',
        name: 'UTP',
        code: '03',
        fullName: 'شبکه UTP',
        fullCode: '02/03',
      },
    ]);
  });

  it('defaults missing fields, a missing parent being the root', () => {
    let folders: unknown;
    gateway.list().subscribe((value) => (folders = value));

    httpMock.expectOne('/api/product-folders').flush([{}]);

    expect(folders).toEqual([
      { id: '', parentId: null, name: '', code: '', fullName: '', fullCode: '' },
    ]);
  });

  it('registers a folder in a parent and answers its id', () => {
    let id: unknown;
    gateway.register({ parentId: 'f1', name: 'UTP' }).subscribe((value) => (id = value));

    const request = httpMock.expectOne({ method: 'POST', url: '/api/product-folders' });
    expect(request.request.body).toEqual({ parentId: 'f1', name: 'UTP' });
    request.flush({ id: 'f2' });

    expect(id).toBe('f2');
  });

  it('edits a folder’s name and code', () => {
    gateway.update('f1', { name: 'Network', code: '02', applyToRelatedRecords: true }).subscribe();

    const request = httpMock.expectOne({ method: 'PATCH', url: '/api/product-folders/f1' });
    expect(request.request.body).toEqual({
      name: 'Network',
      code: '02',
      applyToRelatedRecords: true,
    });
    request.flush(null, { status: 204, statusText: 'No Content' });
  });

  it('renames a folder without sending its code', () => {
    gateway.update('f1', { name: 'Network' }).subscribe();

    const request = httpMock.expectOne({ method: 'PATCH', url: '/api/product-folders/f1' });
    expect(request.request.body).toEqual({ name: 'Network' });
    request.flush(null, { status: 204, statusText: 'No Content' });
  });

  it('moves a folder into another, or to the root', () => {
    gateway.move('f2', 'f3').subscribe();
    gateway.move('f3', null).subscribe();

    const [intoFolder, toRoot] = httpMock.match({ method: 'POST' });
    expect(intoFolder.request.url).toBe('/api/product-folders/f2/move');
    expect(intoFolder.request.body).toEqual({ parentId: 'f3' });
    expect(toRoot.request.url).toBe('/api/product-folders/f3/move');
    expect(toRoot.request.body).toEqual({ parentId: null });
    intoFolder.flush(null, { status: 204, statusText: 'No Content' });
    toRoot.flush(null, { status: 204, statusText: 'No Content' });
  });

  it('answers how many folders a delete would remove', () => {
    let count: unknown;
    gateway.deletionCount('f1').subscribe((value) => (count = value));

    httpMock
      .expectOne({ method: 'GET', url: '/api/product-folders/f1/deletion' })
      .flush({ folderCount: 4 });

    expect(count).toBe(4);
  });

  it('deletes a folder and everything below it', () => {
    gateway.delete('f1').subscribe();

    httpMock
      .expectOne({ method: 'DELETE', url: '/api/product-folders/f1' })
      .flush(null, { status: 204, statusText: 'No Content' });
  });
});
