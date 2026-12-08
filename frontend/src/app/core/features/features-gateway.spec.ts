import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { AppFeatures, FeaturesGateway } from './features-gateway';

describe('FeaturesGateway', () => {
  let gateway: FeaturesGateway;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });

    gateway = TestBed.inject(FeaturesGateway);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('reads which startup-toggled sections are on', () => {
    let features: AppFeatures | undefined;
    gateway.features().subscribe((value) => (features = value));

    httpMock.expectOne({ method: 'GET', url: '/api/features' }).flush({ finance: true });

    expect(features).toEqual({ finance: true });
  });

  it('counts a section the answer leaves out as off', () => {
    let features: AppFeatures | undefined;
    gateway.features().subscribe((value) => (features = value));

    httpMock.expectOne({ method: 'GET', url: '/api/features' }).flush({});

    expect(features).toEqual({ finance: false });
  });
});
