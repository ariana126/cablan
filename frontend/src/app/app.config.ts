import { provideHttpClient, withInterceptors, withXhr } from '@angular/common/http';
import { ApplicationConfig, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideRouter, withComponentInputBinding } from '@angular/router';

import { routes } from './app.routes';
import { provideNumberInputWheelGuard } from './core/forms/number-input-wheel-guard';
import { accessTokenInterceptor } from './core/http/access-token-interceptor';
import { provideJalaliDateAdapter } from './core/material/jalali-date-adapter';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    // `withComponentInputBinding` binds route and query params straight to `input()` signals, so a
    // page reads `returnUrl` as an input rather than reaching into `ActivatedRoute.snapshot`.
    provideRouter(routes, withComponentInputBinding()),
    // The contract's `bearer` scheme is not generated, so it lives in this interceptor rather than
    // being threaded through every generated call. A request that must go out unauthenticated opts
    // out at the call site with `{ context: anonymous() }` — see core/http/auth-context.ts.
    // `withXhr` keeps requests on XMLHttpRequest, as they were before Angular 22 made fetch the default.
    provideHttpClient(withXhr(), withInterceptors([accessTokenInterceptor])),
    // What makes every `mat-datepicker` and `mat-timepicker` in the app a Jalali calendar and a
    // 24-hour Persian clock — see core/material/jalali-date-adapter.ts, and
    // core/date/jalali-datetime.ts for why the app carries no calendar arithmetic of its own.
    provideJalaliDateAdapter(),
    // The mouse wheel never changes a number field's value, in any form the app has or will have —
    // see core/forms/number-input-wheel-guard.ts.
    provideNumberInputWheelGuard(),
  ],
};
