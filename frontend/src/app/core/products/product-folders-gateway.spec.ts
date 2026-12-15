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

  it('edits a folder’s code', () => {
    gateway.update('f1', { code: '02', applyToRelatedRecords: true }).subscribe();

    const request = httpMock.expectOne({ method: 'PATCH', url: '/api/product-folders/f1' });
    expect(request.request.body).toEqual({ code: '02', applyToRelatedRecords: true });
    request.flush(null, { status: 204, statusText: 'No Content' });
  });
});
