import { DomainException } from '@framework/domain';

// The code counterpart of `ProductTreeNameTaken`: no two folders or products
// under one parent may have the same code. A 409 `product-tree-code-taken`
// carrying `code`.
export class ProductTreeCodeTaken extends DomainException {
  private constructor(public readonly code: string) {
    super(`Another folder or product here already has the code "${code}"`);
  }

  static of(code: string): ProductTreeCodeTaken {
    return new ProductTreeCodeTaken(code);
  }
}
