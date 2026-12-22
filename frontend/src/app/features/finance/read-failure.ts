import { HttpErrorResponse } from '@angular/common/http';

import { PROBLEM, toProblemDetails } from '../../core/http/problem-details';

/** Why a page read live from Nosa has nothing to show. */
export type ReadFailure = 'not-found' | 'forbidden' | 'sales-data-unavailable' | 'other';

/** What a failed read means for the page; `undefined` while it has not failed. */
export function readFailure(error: unknown): ReadFailure | undefined {
  if (error === undefined) {
    return undefined;
  }
  if (error instanceof HttpErrorResponse) {
    if (error.status === 404) {
      return 'not-found';
    }
    if (error.status === 403) {
      return 'forbidden';
    }
    if (error.status === 503 && toProblemDetails(error)?.type === PROBLEM.salesDataUnavailable) {
      return 'sales-data-unavailable';
    }
  }
  return 'other';
}
