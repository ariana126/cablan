import { inject, Injectable } from '@angular/core';
import { map, Observable } from 'rxjs';

import { FeaturesService } from '../../api/features/features.service';

/**
 * Which sections of the product a startup setting switched on (`GET /api/features`). Each is a
 * boolean the backend reads once at start (`FINANCE_ENABLED`, …), the same for every user; a
 * section that is off does not exist in the UI for anyone — its menu category, its pages and its
 * home shortcuts are gone, and a bookmark to one of its pages lands home.
 */
export interface AppFeatures {
  /** «فروش», «خزانه» and «مالی» (finance area 0, ADR 0012). */
  readonly finance: boolean;
}

/** A startup-toggled section, by its key in `AppFeatures`. */
export type Feature = keyof AppFeatures;

/** Every section off: what holds before the answer is in, and what a failed read falls back to. */
export const NO_FEATURES: AppFeatures = { finance: false };

/** `GET /api/features` — any signed-in user may ask. */
@Injectable({ providedIn: 'root' })
export class FeaturesGateway {
  private readonly api = inject(FeaturesService);

  features(): Observable<AppFeatures> {
    return this.api
      .featuresControllerFeatures()
      .pipe(map((view) => ({ finance: view?.finance === true })));
  }
}
