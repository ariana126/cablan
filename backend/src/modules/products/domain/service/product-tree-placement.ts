import { ProductFullNameTaken } from '../exceptions/product-full-name-taken.exception';
import { ProductTreeCodeTaken } from '../exceptions/product-tree-code-taken.exception';
import { ProductTreeParentFull } from '../exceptions/product-tree-parent-full.exception';
import { TreeNodeCode } from '../value/tree-node-code.vo';

/** A folder or product already under the parent a node is placed in. */
export interface TreeSibling {
  readonly id: string;
  readonly code: string;
}

/**
 * What a folder or product may be called under its parent: folders and
 * products there share one namespace of codes, each unique in it, and the
 * system gives a new one the smallest free (issue #148). Names need no rule
 * of their own — a folder is told apart by its value, a product by its full
 * name, unique in the whole system. Compared exactly.
 */
export const ProductTreePlacement = {
  /** Refuses `code` for the node `id` when another beside it has it. */
  assertCodeFree(
    siblings: readonly TreeSibling[],
    id: string,
    code: string,
  ): void {
    if (siblings.some((each) => each.id !== id && each.code === code)) {
      throw ProductTreeCodeTaken.of(code);
    }
  },

  /**
   * The smallest of `01`…`99` no folder or product under the parent holds.
   * Any other code (`TMP-<n>`) holds no number. `ProductTreeParentFull` when
   * all 99 are taken.
   */
  smallestFreeCode(
    siblings: readonly TreeSibling[],
    parentId: string | null,
  ): TreeNodeCode {
    const taken = new Set(siblings.map((sibling) => sibling.code));
    for (
      let number = TreeNodeCode.FIRST_NUMBER;
      number <= TreeNodeCode.LAST_NUMBER;
      number++
    ) {
      const code = TreeNodeCode.ofNumber(number);
      if (!taken.has(code.asString())) {
        return code;
      }
    }
    throw ProductTreeParentFull.of(parentId);
  },

  /**
   * Refuses `fullName` when `holder` — the product having it, if any — isn't
   * the product `id` it is being given to. Two requests giving one name at
   * once are told apart by the unique index on `product.full_name`.
   */
  assertFullNameFree(
    fullName: string,
    holder: { readonly id: string } | null,
    id?: string,
  ): void {
    if (holder !== null && holder.id !== id) {
      throw ProductFullNameTaken.of(fullName);
    }
  },
};
