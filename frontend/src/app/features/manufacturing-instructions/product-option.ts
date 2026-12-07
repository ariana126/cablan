import { AppProduct } from '../../core/products/products-gateway';

/** «<full name> — <full code>» (the product tree): a product picker's option, found by either; once
 * chosen the box shows the full name alone (`chosenLabel`). A product the tree's carry-over has not
 * reached has no code, and shows its name alone. */
export function productOptionLabel(product: AppProduct): string {
  return product.fullCode === null ? product.fullName : `${product.fullName} — ${product.fullCode}`;
}
