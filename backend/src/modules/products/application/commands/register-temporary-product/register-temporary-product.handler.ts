import { UnitOfWork } from '@framework/application';
import { CommandHandler, ICommandHandler } from '@nestjs/cqrs';
import { ProductReadModel } from '@products/application/queries/list-products/product.read-model';
import { ProductReadModels } from '@products/application/service/product-read-models';
import { ProductTree } from '@products/application/service/product-tree';
import { ProductTreeLock } from '@products/application/service/product-tree-lock';
import { Product } from '@products/domain/product.aggregate';
import { ProductRepository } from '@products/domain/service/product.repository';
import { TemporaryProductRegistrationRepository } from '@products/domain/service/temporary-product-registration.repository';

import { RegisterTemporaryProductCommand } from './register-temporary-product.command';

/**
 * Registers a product by its full name alone, at the root with the next
 * `TMP-<n>` code, while the System Admin allows it (issue #152).
 */
@CommandHandler(RegisterTemporaryProductCommand)
export class RegisterTemporaryProductHandler implements ICommandHandler<
  RegisterTemporaryProductCommand,
  ProductReadModel
> {
  constructor(
    private readonly registrations: TemporaryProductRegistrationRepository,
    private readonly products: ProductRepository,
    private readonly tree: ProductTree,
    private readonly readModels: ProductReadModels,
    private readonly lock: ProductTreeLock,
    private readonly unitOfWork: UnitOfWork,
  ) {}

  async execute(
    command: RegisterTemporaryProductCommand,
  ): Promise<ProductReadModel> {
    return this.unitOfWork.run(async () => {
      // Exclusive, before reading: switching it off takes the same lock, so
      // none is registered after that, and no number is given twice.
      await this.lock.lockStructureExclusive();
      const registration = await this.registrations.current();
      registration.assertEnabled();
      await this.tree.assertFullNameFree(command.name.asFullName().asString());
      const code = registration.issueCode(
        await this.tree.highestTemporaryNumber(),
      );
      const product = Product.registerTemporary(command.name, code);
      await this.registrations.save(registration);
      await this.products.save(product);

      return this.readModels.of(product);
    });
  }
}
