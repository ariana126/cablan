import { inject, Injectable } from '@angular/core';
import { map, Observable } from 'rxjs';

import { TemporaryProductsService } from '../../api/temporary-products/temporary-products.service';
import { AppProduct, toAppProduct } from './products-gateway';

/**
 * Temporary products (issue #152): while the System Admin has their registration switched on, whoever
 * registers products may register one by its full name alone. The API stars the name, gives it a
 * `TMP-<n>` code and files it at the root, so it is an unclassified `AppProduct` like any other.
 */
@Injectable({ providedIn: 'root' })
export class TemporaryProductsGateway {
  private readonly api = inject(TemporaryProductsService);

  isRegistrationEnabled(): Observable<boolean> {
    return this.api.temporaryProductRegistrationControllerGet().pipe(map(({ enabled }) => enabled));
  }

  /** The System Admin's alone. Answers the state as saved. */
  setRegistrationEnabled(enabled: boolean): Observable<boolean> {
    return this.api
      .temporaryProductRegistrationControllerSet({ enabled })
      .pipe(map((saved) => saved.enabled));
  }

  /** `name` as typed: the star is the API's to add. */
  register(name: string): Observable<AppProduct> {
    return this.api.temporaryProductControllerRegister({ name }).pipe(map(toAppProduct));
  }
}
