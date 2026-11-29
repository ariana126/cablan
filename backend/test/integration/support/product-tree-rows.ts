import { randomUUID } from 'node:crypto';

/**
 * A product row placed at the root of the product tree, for a case that
 * writes products straight into `product`: its name, a fresh code, and the
 * full name and code a root product has (its own). A row without them is one
 * stored before the tree and not yet carried over, which can be read but not
 * edited.
 */
export function productRowAtRoot(name: string) {
  const code = `P-${randomUUID()}`;
  return { name, code, fullName: name, fullCode: code };
}
