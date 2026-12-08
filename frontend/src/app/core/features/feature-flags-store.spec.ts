import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { SessionStore } from '../identity/session-store';
import { fakeAccessToken } from '../identity/testing/fake-access-token';
import { FeatureFlagsStore } from './feature-flags-store';

describe('FeatureFlagsStore', () => {
  let store: FeatureFlagsStore;
  let session: SessionStore;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });

    store = TestBed.inject(FeatureFlagsStore);
    session = TestBed.inject(SessionStore);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('holds every section off until it has asked', () => {
    expect(store.features()).toEqual({ finance: false });
  });

  it('asks nothing without a session, and answers every section off', async () => {
    expect(await store.load()).toEqual({ finance: false });
    httpMock.expectNone('/api/features');
  });

  it('loads the sections once signed in, and publishes them', async () => {
    session.store(fakeAccessToken());

    const loaded = store.load();
    httpMock.expectOne({ method: 'GET', url: '/api/features' }).flush({ finance: true });

    expect(await loaded).toEqual({ finance: true });
    expect(store.features()).toEqual({ finance: true });
  });

  it('asks once per session, however many callers', async () => {
    session.store(fakeAccessToken());

    const first = store.load();
    const second = store.load();
    httpMock.expectOne('/api/features').flush({ finance: true });
    await Promise.all([first, second]);
    await store.load();

    httpMock.expectNone('/api/features');
  });

  it('asks again for a new session', async () => {
    session.store(fakeAccessToken());
    const first = store.load();
    httpMock.expectOne('/api/features').flush({ finance: true });
    await first;

    session.store(fakeAccessToken({ subject: '2' }));
    const second = store.load();
    httpMock.expectOne('/api/features').flush({ finance: false });

    expect(await second).toEqual({ finance: false });
    expect(store.features()).toEqual({ finance: false });
  });

  // A new session must not inherit the last one's sections when its own read fails.
  it('turns every section off when a new session’s read fails', async () => {
    session.store(fakeAccessToken());
    const first = store.load();
    httpMock.expectOne('/api/features').flush({ finance: true });
    await first;

    session.store(fakeAccessToken({ subject: '2' }));
    const failed = store.load();
    httpMock
      .expectOne('/api/features')
      .flush(null, { status: 500, statusText: 'Internal Server Error' });

    expect(await failed).toEqual({ finance: false });
    expect(store.features()).toEqual({ finance: false });
  });

  // A failed read must not switch a section off for the rest of the session.
  it('answers every section off when the read fails, and asks again next time', async () => {
    session.store(fakeAccessToken());
    const failed = store.load();
    httpMock
      .expectOne('/api/features')
      .flush(null, { status: 500, statusText: 'Internal Server Error' });
    expect(await failed).toEqual({ finance: false });

    const retried = store.load();
    httpMock.expectOne('/api/features').flush({ finance: true });

    expect(await retried).toEqual({ finance: true });
  });
});
