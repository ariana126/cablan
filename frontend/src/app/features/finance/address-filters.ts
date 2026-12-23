import { effect, inject, Signal, untracked } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';

type AddressParams = Readonly<Record<string, string | null>>;

/**
 * Keeps a list's filters in its address (finance area 8), so a filtered list can be bookmarked,
 * linked to and come back to: whenever the filters now `chosen` are not what the address was
 * `addressed` as, they are written there, replacing the entry in the history. Both are the page's
 * query parameters, `null` for one left out; both `null` while the list has not been read, since the
 * address cannot be understood before it has. Call it in an injection context.
 */
export function keepInAddress(
  chosen: Signal<AddressParams | null>,
  addressed: Signal<AddressParams | null>,
): void {
  const router = inject(Router);
  const route = inject(ActivatedRoute);

  effect(() => {
    const queryParams = chosen();
    const current = untracked(addressed);
    if (
      queryParams === null ||
      current === null ||
      Object.entries(queryParams).every(([name, value]) => current[name] === value)
    ) {
      return;
    }
    void router.navigate([], {
      relativeTo: route,
      queryParams,
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  });
}
