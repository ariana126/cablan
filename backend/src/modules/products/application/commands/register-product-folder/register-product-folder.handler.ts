import { UnitOfWork } from '@framework/application';
import { CommandHandler, ICommandHandler } from '@nestjs/cqrs';
import { ProductTree } from '@products/application/service/product-tree';
import { ProductTreeLock } from '@products/application/service/product-tree-lock';
import { ProductFolder } from '@products/domain/product-folder.aggregate';
import { ProductFolderRepository } from '@products/domain/service/product-folder.repository';

import { RegisterProductFolderCommand } from './register-product-folder.command';

/** Registers a folder of the product tree; answers its id. */
@CommandHandler(RegisterProductFolderCommand)
export class RegisterProductFolderHandler implements ICommandHandler<
  RegisterProductFolderCommand,
  string
> {
  constructor(
    private readonly folders: ProductFolderRepository,
    private readonly tree: ProductTree,
    private readonly lock: ProductTreeLock,
    private readonly unitOfWork: UnitOfWork,
  ) {}

  execute(command: RegisterProductFolderCommand): Promise<string> {
    return this.unitOfWork.run(async () => {
      await this.lock.lockStructureShared();
      const location = await this.tree.locationIn(command.parentId);
      await this.lock.lockParents([command.parentId]);
      await this.tree.assertFree(command.parentId, {
        name: command.name.asString(),
        code: command.code.asString(),
      });
      const folder = ProductFolder.register(
        location,
        command.name,
        command.code,
      );
      await this.folders.save(folder);
      return folder.id.asString();
    });
  }
}
