import { ProductCannotHaveChildren } from '../exceptions/product-cannot-have-children.exception';
import { ProductFullNameTaken } from '../exceptions/product-full-name-taken.exception';
import { ProductTreeCodeTaken } from '../exceptions/product-tree-code-taken.exception';
import { ProductTreeNameTaken } from '../exceptions/product-tree-name-taken.exception';

/**
 * A folder or product already under the parent a node is placed in. `name`
 * is `null` for a node holding no name in the namespace: a path-named
 * product without a closing phrase (issue #141).
 */
export interface TreeSibling {
  readonly kind: 'folder' | 'product';
  readonly id: string;
  readonly name: string | null;
  readonly code: string;
}

/**
 * The node being placed: its own name and code — and its id, when it exists.
 * `name` is `null` when it takes no place among its siblings' names: a
 * path-named product without a closing phrase (issue #141), told apart by
 * its full name instead. A folder always has one.
 */
export interface TreeCandidate {
  readonly id?: string;
  readonly name: string | null;
  readonly code: string;
}

/**
 * Whether a node may take a name and code under one parent: folders and
 * products there share one namespace, names and codes each unique in it.
 * Names are checked against every sibling first, then codes, so a node
 * clashing on both is refused for its name. Compared exactly — the value
 * objects already normalised digits and whitespace.
 */
export const ProductTreePlacement = {
  assertFree(siblings: readonly TreeSibling[], candidate: TreeCandidate): void {
    const others = siblings.filter((sibling) => sibling.id !== candidate.id);
    const { name } = candidate;
    if (name !== null && others.some((sibling) => sibling.name === name)) {
      throw ProductTreeNameTaken.of(name);
    }
    if (others.some((sibling) => sibling.code === candidate.code)) {
      throw ProductTreeCodeTaken.of(candidate.code);
    }
  },

  /**
   * A product's full name is unique across the whole tree (R4): names may
   * hold spaces, so two paths can spell one. Refuses `fullName` when
   * `holder` — the product already holding it, if any — is not among
   * `candidateIds`, the products the name is being given to. Checked last,
   * after the sibling name and code. Run under the parents' locks; across
   * different parents the unique index on `product.full_name` is the
   * backstop that finally enforces it.
   */
  assertFullNameFree(
    fullName: string,
    holder: { readonly id: string } | null,
    candidateIds: readonly string[] = [],
  ): void {
    if (holder !== null && !candidateIds.includes(holder.id)) {
      throw ProductFullNameTaken.of(fullName);
    }
  },

  /** A product is always a leaf (R6): nothing may be placed in it. */
  refuseAsParent(product: { readonly id: string }): never {
    throw ProductCannotHaveChildren.of(product.id);
  },
};
