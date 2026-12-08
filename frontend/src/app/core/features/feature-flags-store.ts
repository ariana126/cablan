import { inject, Injectable, Signal, signal } from '@angular/core';
import { catchError, firstValueFrom, of } from 'rxjs';

import { SessionStore } from '../identity/session-store';
import { AppFeatures, FeaturesGateway, NO_FEATURES } from './features-gateway';

/**
 * The startup-toggled sections, read once per session after sign-in and remembered — the twin of
 * `CurrentUserStore`, and awaited beside it by `guardedRoute` before any page renders, so the drawer
 * and the home page (which read `features()`) know them by then.
 *
 * `GET /api/features` needs a session, so without one nothing is asked and every section is off.
 * A failed read answers every section off **and is not remembered**: the next navigation asks again,
 * so a network blip hides a section for one page at most, never for the rest of the session. It
 * also turns `features()` off unless this very session already read them — a new session never
 * keeps the previous one's sections.
 */
@Injectable({ providedIn: 'root' })
export class FeatureFlagsStore {
  private readonly gateway = inject(FeaturesGateway);
  private readonly session = inject(SessionStore);

  private readonly current = signal<AppFeatures>(NO_FEATURES);

  /** The in-flight or settled read, shared by concurrent callers. */
  private pending: Promise<AppFeatures> | null = null;

  /** The token `pending` was read with: a new session asks again. */
  private pendingFor = '';

  /** The token `features()` was read with — `''` while it holds no session's answer. */
  private settledFor = '';

  /** Every section off until the answer is in. */
  readonly features: Signal<AppFeatures> = this.current.asReadonly();

  load(): Promise<AppFeatures> {
    const token = this.session.accessToken();
    if (token === '') {
      return Promise.resolve(NO_FEATURES);
    }
    if (token !== this.pendingFor) {
      this.pending = null;
    }

    const pending =
      this.pending ??
      firstValueFrom(
        this.gateway.features().pipe(catchError(() => of<AppFeatures | null>(null))),
      ).then((features) => {
        if (features === null) {
          if (this.pending === pending) {
            // Not remembered: the next caller asks again. What this session already read stays;
            // what another session read does not.
            this.pending = null;
            this.pendingFor = '';
            if (this.settledFor !== token) {
              this.current.set(NO_FEATURES);
              this.settledFor = '';
            }
          }
          return NO_FEATURES;
        }
        if (this.pending === pending) {
          this.current.set(features);
          this.settledFor = token;
        }
        return features;
      });
    this.pending = pending;
    this.pendingFor = token;

    return pending;
  }
}
