import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { AppStandardBom, StandardBomsGateway } from './standard-boms-gateway';

describe('StandardBomsGateway', () => {
  let gateway: StandardBomsGateway;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });

    gateway = TestBed.inject(StandardBomsGateway);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('lists every standard BOM with its MI, registration time and whether it is current', () => {
    let standardBoms: AppStandardBom[] | undefined;
    gateway.list().subscribe((value) => (standardBoms = value));

    httpMock.expectOne({ method: 'GET', url: '/api/standard-boms' }).flush([
      {
        id: '1',
        manufacturingInstructionId: 'mi-1',
        miCode: '1234',
        standardLength: 305,
        active: true,
        description: 'برای کابل شبکه',
        productId: 'product-1',
        productName: 'کابل شبکه',
        productCode: '02/7',
        registeredAt: '2026-12-01T08:00:00.000Z',
        isCurrent: true,
        components: [
          {
            id: '2',
            name: 'پیچ شش‌گوش',
            materials: [{ id: '3', name: 'میلگرد فولادی', weight: 150 }],
          },
        ],
      },
    ]);

    expect(standardBoms).toEqual([
      {
        id: '1',
        manufacturingInstructionId: 'mi-1',
        miCode: '1234',
        standardLength: 305,
        active: true,
        description: 'برای کابل شبکه',
        productId: 'product-1',
        productName: 'کابل شبکه',
        registeredAt: '2026-12-01T08:00:00.000Z',
        isCurrent: true,
        components: [
          {
            id: '2',
            name: 'پیچ شش‌گوش',
            materials: [{ id: '3', name: 'میلگرد فولادی', weight: 150 }],
          },
        ],
      },
    ]);
  });

  it("lists one MI's standard BOMs, asking the API for that MI alone", () => {
    gateway.listOfMi('mi-1').subscribe();

    const request = httpMock.expectOne((candidate) => candidate.url === '/api/standard-boms');
    expect(request.request.params.get('manufacturingInstructionId')).toBe('mi-1');
    request.flush([]);
  });

  it('defaults missing fields on a list item', () => {
    let standardBoms: unknown;
    gateway.list().subscribe((value) => (standardBoms = value));

    httpMock.expectOne({ method: 'GET', url: '/api/standard-boms' }).flush([{}]);

    expect(standardBoms).toEqual([
      {
        id: '',
        manufacturingInstructionId: '',
        miCode: '',
        standardLength: 0,
        active: false,
        description: '',
        productId: '',
        productName: '',
        registeredAt: '',
        isCurrent: false,
        components: [],
      },
    ]);
  });

  it('registers a standard BOM for an MI with a weight per line', () => {
    let completed = false;
    const body = {
      manufacturingInstructionId: 'mi-1',
      active: true,
      weights: [{ componentId: 'component-1', materialId: 'material-1', weight: 150 }],
    };
    gateway.register(body).subscribe(() => (completed = true));

    const request = httpMock.expectOne({ method: 'POST', url: '/api/standard-boms' });
    expect(request.request.body).toEqual(body);
    request.flush({ id: '1' }, { status: 201, statusText: 'Created' });

    expect(completed).toBe(true);
  });

  it('edits a standard BOM', () => {
    let completed = false;
    const changes = {
      active: false,
      weights: [{ componentId: 'component-1', materialId: 'material-1', weight: 200 }],
    };
    gateway.update('1', changes).subscribe(() => (completed = true));

    const request = httpMock.expectOne({ method: 'PATCH', url: '/api/standard-boms/1' });
    expect(request.request.body).toEqual(changes);
    request.flush(null, { status: 204, statusText: 'No Content' });

    expect(completed).toBe(true);
  });

  it('deletes a standard BOM', () => {
    let completed = false;
    gateway.delete('1').subscribe(() => (completed = true));

    httpMock
      .expectOne({ method: 'DELETE', url: '/api/standard-boms/1' })
      .flush(null, { status: 204, statusText: 'No Content' });

    expect(completed).toBe(true);
  });
});
