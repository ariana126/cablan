import { AppProductFolder } from '../../core/products/product-folders-gateway';
import { ProductNaming } from '../../core/products/products-gateway';

/**
 * How the product form makes a full name (issue #141, design
 * `docs/superpowers/specs/2026-11-30-manual-product-naming-design.md`). The server stores and owns
 * the full name; these only preview what a save will store, with the server's rule: path naming
 * joins the folder's names and the closing phrase, skipping an empty one, with a space; manual
 * naming is the name typed.
 */

/** «نحوه نام‌گذاری»'s choices, path naming (the default) first. */
export const NAMING_CHOICES: readonly { readonly value: ProductNaming; readonly label: string }[] =
  [
    { value: 'path', label: 'بر اساس مسیر' },
    { value: 'manual', label: 'دستی' },
  ];

/** The name field's label: the optional closing phrase, or the required whole full name. */
export function nameFieldLabel(naming: ProductNaming): string {
  return naming === 'manual' ? 'نام کامل' : 'عبارت تکمیلی';
}

/** The full name a save will store — `folder` is the chosen «پوشه», `undefined` at the root. */
export function productFullName(
  naming: ProductNaming,
  name: string,
  folder: AppProductFolder | undefined,
): string {
  const own = name.trim();
  if (naming === 'manual') {
    return own;
  }
  return [folder?.fullName ?? '', own].filter((part) => part !== '').join(' ');
}

/**
 * The name field's text once the naming switches to `next`, keeping the full name where it can:
 * manual naming starts from the full name the path made; path naming keeps what follows the
 * folder's names when the manual name starts with them, and any other manual name whole.
 */
export function nameForNaming(
  next: ProductNaming,
  name: string,
  folder: AppProductFolder | undefined,
): string {
  if (next === 'manual') {
    return productFullName('path', name, folder);
  }
  const prefix = folder?.fullName ?? '';
  const own = name.trim();
  if (prefix === '') {
    return own;
  }
  if (own === prefix) {
    return '';
  }
  return own.startsWith(`${prefix} `) ? own.slice(prefix.length + 1).trim() : own;
}
