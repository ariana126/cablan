import { AddProductAttributeValueHandler } from '@products/application/commands/add-product-attribute-value/add-product-attribute-value.handler';
import { AddProductFamilyAttributeHandler } from '@products/application/commands/add-product-family-attribute/add-product-family-attribute.handler';
import { ClassifyProductHandler } from '@products/application/commands/classify-product/classify-product.handler';
import { ConfirmMaterialImportHandler } from '@products/application/commands/confirm-material-import/confirm-material-import.handler';
import { DeleteComponentHandler } from '@products/application/commands/delete-component/delete-component.handler';
import { DeleteMaterialHandler } from '@products/application/commands/delete-material/delete-material.handler';
import { DeleteProductHandler } from '@products/application/commands/delete-product/delete-product.handler';
import { DeleteProductAttributeHandler } from '@products/application/commands/delete-product-attribute/delete-product-attribute.handler';
import { DeleteProductFamilyHandler } from '@products/application/commands/delete-product-family/delete-product-family.handler';
import { EditComponentHandler } from '@products/application/commands/edit-component/edit-component.handler';
import { EditMaterialHandler } from '@products/application/commands/edit-material/edit-material.handler';
import { EditProductHandler } from '@products/application/commands/edit-product/edit-product.handler';
import { EditProductFamilyHandler } from '@products/application/commands/edit-product-family/edit-product-family.handler';
import { EditProductFolderHandler } from '@products/application/commands/edit-product-folder/edit-product-folder.handler';
import { RegisterComponentHandler } from '@products/application/commands/register-component/register-component.handler';
import { RegisterMaterialHandler } from '@products/application/commands/register-material/register-material.handler';
import { RegisterProductHandler } from '@products/application/commands/register-product/register-product.handler';
import { RegisterProductAttributeHandler } from '@products/application/commands/register-product-attribute/register-product-attribute.handler';
import { RegisterProductFamilyHandler } from '@products/application/commands/register-product-family/register-product-family.handler';
import { RegisterTemporaryProductHandler } from '@products/application/commands/register-temporary-product/register-temporary-product.handler';
import { RemoveProductAttributeValueHandler } from '@products/application/commands/remove-product-attribute-value/remove-product-attribute-value.handler';
import { RemoveProductFamilyAttributeHandler } from '@products/application/commands/remove-product-family-attribute/remove-product-family-attribute.handler';
import { RenameProductAttributeHandler } from '@products/application/commands/rename-product-attribute/rename-product-attribute.handler';
import { RenameProductAttributeValueHandler } from '@products/application/commands/rename-product-attribute-value/rename-product-attribute-value.handler';
import { RevertMaterialImportHandler } from '@products/application/commands/revert-material-import/revert-material-import.handler';
import { SetAllowedValuesHandler } from '@products/application/commands/set-allowed-values/set-allowed-values.handler';
import { SetTemporaryProductRegistrationHandler } from '@products/application/commands/set-temporary-product-registration/set-temporary-product-registration.handler';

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
  ClassifyProductHandler,
  DeleteProductHandler,
  // temporary products
  RegisterTemporaryProductHandler,
  SetTemporaryProductRegistrationHandler,
  // product folders
  EditProductFolderHandler,
  // attributes
  RegisterProductAttributeHandler,
  RenameProductAttributeHandler,
  DeleteProductAttributeHandler,
  AddProductAttributeValueHandler,
  RenameProductAttributeValueHandler,
  RemoveProductAttributeValueHandler,
  // families
  RegisterProductFamilyHandler,
  EditProductFamilyHandler,
  DeleteProductFamilyHandler,
  SetAllowedValuesHandler,
  AddProductFamilyAttributeHandler,
  RemoveProductFamilyAttributeHandler,
];
