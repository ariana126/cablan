import { AppSalesPlanCustomer } from '../../core/finance/sales-plan-gateway';
import { SearchableSelectOption } from '../../ui/searchable-select/searchable-select';
import { NOTHING } from './account-labels';

/** The empty value of a customer filter, and the option that leads back to it. */
export const EVERY_CUSTOMER = 'همه مشتریان';

/** The code stands in for a name Nosa lacks. */
export function customerText(customer: AppSalesPlanCustomer | null): string {
  return customer === null ? NOTHING : (customer.name ?? customer.detailCode);
}

/** Every customer of `records` once: by name then code, the nameless last. */
export function customerFilterOptions(
  records: readonly { readonly customer: AppSalesPlanCustomer | null }[],
): SearchableSelectOption[] {
  const names = new Map<string, string | null>();
  for (const { customer } of records) {
    if (customer !== null) {
      names.set(customer.detailCode, names.get(customer.detailCode) ?? customer.name);
    }
  }
  const customers = [...names].map(([detailCode, name]) => ({ detailCode, name }));
  return [
    { value: '', label: EVERY_CUSTOMER },
    ...customers.sort(byName).map(({ detailCode, name }) => ({
      value: detailCode,
      label: name === null ? detailCode : `${name} — ${detailCode}`,
      chosenLabel: name ?? detailCode,
    })),
  ];
}

function byName(one: AppSalesPlanCustomer, other: AppSalesPlanCustomer): number {
  if ((one.name === null) !== (other.name === null)) {
    return one.name === null ? 1 : -1;
  }
  return (
    (one.name ?? '').localeCompare(other.name ?? '', 'fa') ||
    one.detailCode.localeCompare(other.detailCode)
  );
}
