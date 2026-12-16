import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { TemporaryProductsGateway } from './temporary-products-gateway';

const SWITCH = '/api/temporary-product-registration';

describe('TemporaryProductsGateway', () => {
  let gateway: TemporaryProductsGateway;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    gateway = TestBed.inject(TemporaryProductsGateway);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpMock.verify());

  it('reads whether temporary registration is on', async () => {
    const enabled = firstValueFrom(gateway.isRegistrationEnabled());
    httpMock.expectOne({ method: 'GET', url: SWITCH }).flush({ enabled: true });

    expect(await enabled).toBe(true);
  });

  it('switches it, and answers the state the API saved', async () => {
    const saved = firstValueFrom(gateway.setRegistrationEnabled(true));
    const request = httpMock.expectOne({ method: 'PUT', url: SWITCH });
    expect(request.request.body).toEqual({ enabled: true });
    request.flush({ enabled: true });

    expect(await saved).toBe(true);
  });

  it('registers a product by its name as typed, and answers it as the product it is', async () => {
    const registered = firstValueFrom(gateway.register(' کابل NYY'));
    const request = httpMock.expectOne({ method: 'POST', url: '/api/temporary-products' });
    expect(request.request.body).toEqual({ name: ' کابل NYY' });
    request.flush(
      {
        id: 'p9',
        name: 'کابل NYY *',
        naming: 'manual',
        code: 'TMP-3',
        folderId: null,
        fullName: 'کابل NYY *',
        fullCode: 'TMP-3',
        familyId: null,
        familyName: null,
        attributes: [],
      },
      { status: 201, statusText: 'Created' },
    );

    expect(await registered).toEqual({
      id: 'p9',
      name: 'کابل NYY *',
      naming: 'manual',
      code: 'TMP-3',
      folderId: null,
      fullName: 'کابل NYY *',
      fullCode: 'TMP-3',
      familyId: null,
      familyName: null,
      attributes: [],
    });
  });
});
