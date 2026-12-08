import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { RecordDependents } from '../http/record-has-dependents';
import {
  AppManufacturingInstruction,
  ManufacturingInstructionsGateway,
} from './manufacturing-instructions-gateway';

const READ_MODEL = {
  id: 'mi-1',
  miCode: 'MI-100',
  standardLength: 305,
  productId: 'product-1',
  productName: 'کابل شبکه LEGRAND',
  productCode: '02/7',
  components: [
    {
      componentId: 'component-1',
      name: 'هادی',
      materials: [{ materialId: 'material-1', name: 'مس' }],
    },
  ],
  standardBomCount: 2,
  currentStandardBomId: 'standard-bom-2',
  createdAt: '2026-12-01T08:00:00.000Z',
  updatedAt: '2026-12-02T08:00:00.000Z',
};

const APP_MODEL: AppManufacturingInstruction = {
  id: 'mi-1',
  miCode: 'MI-100',
  standardLength: 305,
  productId: 'product-1',
  productName: 'کابل شبکه LEGRAND',
  productCode: '02/7',
  components: [{ id: 'component-1', name: 'هادی', materials: [{ id: 'material-1', name: 'مس' }] }],
  standardBomCount: 2,
  currentStandardBomId: 'standard-bom-2',
};

describe('ManufacturingInstructionsGateway', () => {
  let gateway: ManufacturingInstructionsGateway;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    gateway = TestBed.inject(ManufacturingInstructionsGateway);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('lists every MI, its composition named by catalog ids', () => {
    let listed: AppManufacturingInstruction[] | undefined;
    gateway.list().subscribe((value) => (listed = value));

    httpMock
      .expectOne({ method: 'GET', url: '/api/manufacturing-instructions' })
      .flush({ items: [READ_MODEL] });

    expect(listed).toEqual([APP_MODEL]);
  });

  it("lists one product's MIs", () => {
    gateway.list('product-1').subscribe();

    const request = httpMock.expectOne(
      (candidate) => candidate.url === '/api/manufacturing-instructions',
    );
    expect(request.request.params.get('productId')).toBe('product-1');
    request.flush({ items: [] });
  });

  it('defaults the fields a read leaves out', () => {
    let listed: AppManufacturingInstruction[] | undefined;
    gateway.list().subscribe((value) => (listed = value));

    httpMock
      .expectOne({ method: 'GET', url: '/api/manufacturing-instructions' })
      .flush({ items: [{ id: 'mi-1' }] });

    expect(listed).toEqual([
      {
        id: 'mi-1',
        miCode: '',
        standardLength: 0,
        productId: '',
        productName: '',
        productCode: null,
        components: [],
        standardBomCount: 0,
        currentStandardBomId: null,
      },
    ]);
  });

  it('registers an MI and answers it as registered', () => {
    let registered: AppManufacturingInstruction | undefined;
    const body = {
      productId: 'product-1',
      miCode: 'MI-100',
      standardLength: 305,
      components: [{ componentId: 'component-1', materialIds: ['material-1'] }],
    };
    gateway.register(body).subscribe((value) => (registered = value));

    const request = httpMock.expectOne({
      method: 'POST',
      url: '/api/manufacturing-instructions',
    });
    expect(request.request.body).toEqual(body);
    request.flush(READ_MODEL);

    expect(registered).toEqual(APP_MODEL);
  });

  it('updates an MI', () => {
    let done = false;
    gateway.update('mi-1', { standardLength: 500 }).subscribe(() => (done = true));

    const request = httpMock.expectOne({
      method: 'PATCH',
      url: '/api/manufacturing-instructions/mi-1',
    });
    expect(request.request.body).toEqual({ standardLength: 500 });
    request.flush(READ_MODEL);

    expect(done).toBe(true);
  });

  // Issue #147: what a correction would touch, before the System Admin confirms it.
  it('reads the records that use an MI, in the refusal’s vocabulary', () => {
    let dependents: readonly RecordDependents[] | undefined;
    gateway.dependents('mi-1').subscribe((value) => (dependents = value));

    httpMock
      .expectOne({ method: 'GET', url: '/api/manufacturing-instructions/mi-1/dependents' })
      .flush({
        dependents: [
          { kind: 'standard-bom', count: 1, names: ['MI-100'] },
          { kind: 'order', count: 1, names: ['ORD-5001'] },
          { kind: 'daily-bom', count: 2, names: ['ORD-5002', 'ORD-5003'] },
        ],
      });

    expect(dependents).toEqual([
      { kind: 'standard-bom', count: 1, names: ['MI-100'] },
      { kind: 'order', count: 1, names: ['ORD-5001'] },
      { kind: 'daily-bom', count: 2, names: ['ORD-5002', 'ORD-5003'] },
    ]);
  });

  it('defaults what a dependents read leaves out', () => {
    let dependents: readonly RecordDependents[] | undefined;
    gateway.dependents('mi-1').subscribe((value) => (dependents = value));

    httpMock
      .expectOne({ method: 'GET', url: '/api/manufacturing-instructions/mi-1/dependents' })
      .flush({ dependents: [{ kind: 'order', names: ['ORD-5001'] }] });

    expect(dependents).toEqual([{ kind: 'order', count: 1, names: ['ORD-5001'] }]);
  });

  it('deletes an MI', () => {
    let done = false;
    gateway.delete('mi-1').subscribe(() => (done = true));

    httpMock
      .expectOne({ method: 'DELETE', url: '/api/manufacturing-instructions/mi-1' })
      .flush(null, { status: 204, statusText: 'No Content' });

    expect(done).toBe(true);
  });
});
