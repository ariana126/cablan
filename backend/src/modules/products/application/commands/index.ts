import { ConfirmMaterialImportHandler } from '@products/application/commands/confirm-material-import/confirm-material-import.handler';
import { DeleteComponentHandler } from '@products/application/commands/delete-component/delete-component.handler';
import { DeleteMaterialHandler } from '@products/application/commands/delete-material/delete-material.handler';
import { DeleteProductHandler } from '@products/application/commands/delete-product/delete-product.handler';
import { DeleteProductFolderHandler } from '@products/application/commands/delete-product-folder/delete-product-folder.handler';
import { EditComponentHandler } from '@products/application/commands/edit-component/edit-component.handler';
import { EditMaterialHandler } from '@products/application/commands/edit-material/edit-material.handler';
import { EditProductHandler } from '@products/application/commands/edit-product/edit-product.handler';
import { EditProductFolderHandler } from '@products/application/commands/edit-product-folder/edit-product-folder.handler';
import { MoveProductFolderHandler } from '@products/application/commands/move-product-folder/move-product-folder.handler';
import { RegisterComponentHandler } from '@products/application/commands/register-component/register-component.handler';
import { RegisterMaterialHandler } from '@products/application/commands/register-material/register-material.handler';
import { RegisterProductHandler } from '@products/application/commands/register-product/register-product.handler';
import { RegisterProductFolderHandler } from '@products/application/commands/register-product-folder/register-product-folder.handler';
import { RevertMaterialImportHandler } from '@products/application/commands/revert-material-import/revert-material-import.handler';

export const CommandHandlers = [
  // materials
  RegisterMaterialHandler,
  EditMaterialHandler,
  DeleteMaterialHandler,
  ConfirmMaterialImportHandler,
  RevertMaterialImportHandler,
  // components
  RegisterComponentHandler,
  EditComponentHandler,
  DeleteComponentHandler,
  // products
  RegisterProductHandler,
  EditProductHandler,
  DeleteProductHandler,
  // product folders
  RegisterProductFolderHandler,
  EditProductFolderHandler,
  MoveProductFolderHandler,
  DeleteProductFolderHandler,
];
