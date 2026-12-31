import { BomApprovedAuditHandler } from '@audit-logging/application/event-handlers/boms/bom-approved.handler';
import { BomDeletedAuditHandler } from '@audit-logging/application/event-handlers/boms/bom-deleted.handler';
import { BomEditedAuditHandler } from '@audit-logging/application/event-handlers/boms/bom-edited.handler';
import { BomRegisteredAuditHandler } from '@audit-logging/application/event-handlers/boms/bom-registered.handler';
import { BomRejectedAuditHandler } from '@audit-logging/application/event-handlers/boms/bom-rejected.handler';
import { BomReturnedToPendingAuditHandler } from '@audit-logging/application/event-handlers/boms/bom-returned-to-pending.handler';
import { OrderDefinedAuditHandler } from '@audit-logging/application/event-handlers/boms/order-defined.handler';
import { OrderDeletedAuditHandler } from '@audit-logging/application/event-handlers/boms/order-deleted.handler';
import { OrderEditedAuditHandler } from '@audit-logging/application/event-handlers/boms/order-edited.handler';
import { OrderMiCodeAddedAuditHandler } from '@audit-logging/application/event-handlers/boms/order-mi-code-added.handler';
import { AllocationUndoneAuditHandler } from '@audit-logging/application/event-handlers/finance/allocation-undone.handler';
import { ChequeAwaitingCollectionAuditHandler } from '@audit-logging/application/event-handlers/finance/cheque-awaiting-collection.handler';
import { ChequeReturnedToUnpaidAuditHandler } from '@audit-logging/application/event-handlers/finance/cheque-returned-to-unpaid.handler';
import { ConversionUndoneAuditHandler } from '@audit-logging/application/event-handlers/finance/conversion-undone.handler';
import { CreditMoveUndoneAuditHandler } from '@audit-logging/application/event-handlers/finance/credit-move-undone.handler';
import { CreditSpendUndoneAuditHandler } from '@audit-logging/application/event-handlers/finance/credit-spend-undone.handler';
import { CreditSpentAuditHandler } from '@audit-logging/application/event-handlers/finance/credit-spent.handler';
import { InvoiceConvertedAuditHandler } from '@audit-logging/application/event-handlers/finance/invoice-converted.handler';
import { MovedToCreditAuditHandler } from '@audit-logging/application/event-handlers/finance/moved-to-credit.handler';
import { OpeningCreditSetAuditHandler } from '@audit-logging/application/event-handlers/finance/opening-credit-set.handler';
import { OpeningObligationUndoneAuditHandler } from '@audit-logging/application/event-handlers/finance/opening-obligation-undone.handler';
import { OpeningObligationsRecordedAuditHandler } from '@audit-logging/application/event-handlers/finance/opening-obligations-recorded.handler';
import { ProformaApprovedAuditHandler } from '@audit-logging/application/event-handlers/finance/proforma-approved.handler';
import { ProformaClosedAuditHandler } from '@audit-logging/application/event-handlers/finance/proforma-closed.handler';
import { ProformaDeliveriesChangedAuditHandler } from '@audit-logging/application/event-handlers/finance/proforma-deliveries-changed.handler';
import { ProformaDeliveriesRegisteredAuditHandler } from '@audit-logging/application/event-handlers/finance/proforma-deliveries-registered.handler';
import { ProformaReopenedAuditHandler } from '@audit-logging/application/event-handlers/finance/proforma-reopened.handler';
import { ProformaSteppedBackAuditHandler } from '@audit-logging/application/event-handlers/finance/proforma-stepped-back.handler';
import { ProformaTermsChangedAuditHandler } from '@audit-logging/application/event-handlers/finance/proforma-terms-changed.handler';
import { ProformaTermsRegisteredAuditHandler } from '@audit-logging/application/event-handlers/finance/proforma-terms-registered.handler';
import { ProformaVoidedAuditHandler } from '@audit-logging/application/event-handlers/finance/proforma-voided.handler';
import { ReceiptAllocatedAuditHandler } from '@audit-logging/application/event-handlers/finance/receipt-allocated.handler';
import { ReceiptAllocatedToSalesAuditHandler } from '@audit-logging/application/event-handlers/finance/receipt-allocated-to-sales.handler';
import { ReceiptSetAsideAuditHandler } from '@audit-logging/application/event-handlers/finance/receipt-set-aside.handler';
import { ReturnDecidedAuditHandler } from '@audit-logging/application/event-handlers/finance/return-decided.handler';
import { ReturnDecisionUndoneAuditHandler } from '@audit-logging/application/event-handlers/finance/return-decision-undone.handler';
import { UserDeletedAuditHandler } from '@audit-logging/application/event-handlers/identity/user-deleted.handler';
import { UserEditedAuditHandler } from '@audit-logging/application/event-handlers/identity/user-edited.handler';
import { UserRegisteredAuditHandler } from '@audit-logging/application/event-handlers/identity/user-registered.handler';
import { EquipmentDeletedAuditHandler } from '@audit-logging/application/event-handlers/maintenance/equipment-deleted.handler';
import { EquipmentReactivatedAuditHandler } from '@audit-logging/application/event-handlers/maintenance/equipment-reactivated.handler';
import { EquipmentRegisteredAuditHandler } from '@audit-logging/application/event-handlers/maintenance/equipment-registered.handler';
import { EquipmentRenamedAuditHandler } from '@audit-logging/application/event-handlers/maintenance/equipment-renamed.handler';
import { EquipmentRetiredAuditHandler } from '@audit-logging/application/event-handlers/maintenance/equipment-retired.handler';
import { MaintenanceActivityEditedAuditHandler } from '@audit-logging/application/event-handlers/maintenance/maintenance-activity-edited.handler';
import { MaintenanceActivityRegisteredAuditHandler } from '@audit-logging/application/event-handlers/maintenance/maintenance-activity-registered.handler';
import { MaintenanceActivitySpecialtyAssignedAuditHandler } from '@audit-logging/application/event-handlers/maintenance/maintenance-activity-specialty-assigned.handler';
import { MaintenanceExecutionDeletedAuditHandler } from '@audit-logging/application/event-handlers/maintenance/maintenance-execution-deleted.handler';
import { MaintenanceExecutionRecordedAuditHandler } from '@audit-logging/application/event-handlers/maintenance/maintenance-execution-recorded.handler';
import { PmPlanItemAddedAuditHandler } from '@audit-logging/application/event-handlers/maintenance/pm-plan-item-added.handler';
import { PmPlanItemDeactivatedAuditHandler } from '@audit-logging/application/event-handlers/maintenance/pm-plan-item-deactivated.handler';
import { PmPlanItemDeletedAuditHandler } from '@audit-logging/application/event-handlers/maintenance/pm-plan-item-deleted.handler';
import { PmPlanItemIntervalChangedAuditHandler } from '@audit-logging/application/event-handlers/maintenance/pm-plan-item-interval-changed.handler';
import { QcActivityAssignedAuditHandler } from '@audit-logging/application/event-handlers/maintenance/qc-activity-assigned.handler';
import { QcActivityDefinedAuditHandler } from '@audit-logging/application/event-handlers/maintenance/qc-activity-defined.handler';
import { QcActivityDeletedAuditHandler } from '@audit-logging/application/event-handlers/maintenance/qc-activity-deleted.handler';
import { QcActivityRenamedAuditHandler } from '@audit-logging/application/event-handlers/maintenance/qc-activity-renamed.handler';
import { QcActivityUnassignedAuditHandler } from '@audit-logging/application/event-handlers/maintenance/qc-activity-unassigned.handler';
import { QcExecutionDeletedAuditHandler } from '@audit-logging/application/event-handlers/maintenance/qc-execution-deleted.handler';
import { QcExecutionRecordedAuditHandler } from '@audit-logging/application/event-handlers/maintenance/qc-execution-recorded.handler';
import { ManufacturingInstructionDeletedAuditHandler } from '@audit-logging/application/event-handlers/manufacturing-instructions/manufacturing-instruction-deleted.handler';
import { ManufacturingInstructionEditedAuditHandler } from '@audit-logging/application/event-handlers/manufacturing-instructions/manufacturing-instruction-edited.handler';
import { ManufacturingInstructionRegisteredAuditHandler } from '@audit-logging/application/event-handlers/manufacturing-instructions/manufacturing-instruction-registered.handler';
import { StandardBomDeletedAuditHandler } from '@audit-logging/application/event-handlers/manufacturing-instructions/standard-bom-deleted.handler';
import { StandardBomEditedAuditHandler } from '@audit-logging/application/event-handlers/manufacturing-instructions/standard-bom-edited.handler';
import { StandardBomRegisteredAuditHandler } from '@audit-logging/application/event-handlers/manufacturing-instructions/standard-bom-registered.handler';
import { ComponentDeletedAuditHandler } from '@audit-logging/application/event-handlers/products/component-deleted.handler';
import { ComponentRegisteredAuditHandler } from '@audit-logging/application/event-handlers/products/component-registered.handler';
import { ComponentRenamedAuditHandler } from '@audit-logging/application/event-handlers/products/component-renamed.handler';
import { MaterialDeletedAuditHandler } from '@audit-logging/application/event-handlers/products/material-deleted.handler';
import { MaterialEditedAuditHandler } from '@audit-logging/application/event-handlers/products/material-edited.handler';
import { MaterialImportRevertedAuditHandler } from '@audit-logging/application/event-handlers/products/material-import-reverted.handler';
import { MaterialRegisteredAuditHandler } from '@audit-logging/application/event-handlers/products/material-registered.handler';
import { MaterialsImportedAuditHandler } from '@audit-logging/application/event-handlers/products/materials-imported.handler';
import { ProductAttributeDeletedAuditHandler } from '@audit-logging/application/event-handlers/products/product-attribute-deleted.handler';
import { ProductAttributeRegisteredAuditHandler } from '@audit-logging/application/event-handlers/products/product-attribute-registered.handler';
import { ProductAttributeRenamedAuditHandler } from '@audit-logging/application/event-handlers/products/product-attribute-renamed.handler';
import { ProductAttributeValueAddedAuditHandler } from '@audit-logging/application/event-handlers/products/product-attribute-value-added.handler';
import { ProductAttributeValueRemovedAuditHandler } from '@audit-logging/application/event-handlers/products/product-attribute-value-removed.handler';
import { ProductAttributeValueRenamedAuditHandler } from '@audit-logging/application/event-handlers/products/product-attribute-value-renamed.handler';
import { ProductClassifiedAuditHandler } from '@audit-logging/application/event-handlers/products/product-classified.handler';
import { ProductDeletedAuditHandler } from '@audit-logging/application/event-handlers/products/product-deleted.handler';
import { ProductFamilyAllowedValuesChangedAuditHandler } from '@audit-logging/application/event-handlers/products/product-family-allowed-values-changed.handler';
import { ProductFamilyAttributeAddedAuditHandler } from '@audit-logging/application/event-handlers/products/product-family-attribute-added.handler';
import { ProductFamilyAttributeRemovedAuditHandler } from '@audit-logging/application/event-handlers/products/product-family-attribute-removed.handler';
import { ProductFamilyDeletedAuditHandler } from '@audit-logging/application/event-handlers/products/product-family-deleted.handler';
import { ProductFamilyEditedAuditHandler } from '@audit-logging/application/event-handlers/products/product-family-edited.handler';
import { ProductFamilyRegisteredAuditHandler } from '@audit-logging/application/event-handlers/products/product-family-registered.handler';
import { ProductFolderEditedAuditHandler } from '@audit-logging/application/event-handlers/products/product-folder-edited.handler';
import { ProductFullNameChangedAuditHandler } from '@audit-logging/application/event-handlers/products/product-full-name-changed.handler';
import { ProductRegisteredAuditHandler } from '@audit-logging/application/event-handlers/products/product-registered.handler';
import { ProductRenamedAuditHandler } from '@audit-logging/application/event-handlers/products/product-renamed.handler';
import { TemporaryProductRegisteredAuditHandler } from '@audit-logging/application/event-handlers/products/temporary-product-registered.handler';
import { TemporaryProductRegistrationDisabledAuditHandler } from '@audit-logging/application/event-handlers/products/temporary-product-registration-disabled.handler';
import { TemporaryProductRegistrationEnabledAuditHandler } from '@audit-logging/application/event-handlers/products/temporary-product-registration-enabled.handler';

import { InvoiceTermsChangedAuditHandler } from './finance/invoice-terms-changed.handler';
import { InvoiceTermsRegisteredAuditHandler } from './finance/invoice-terms-registered.handler';
import { InvoiceTermsRemovedAuditHandler } from './finance/invoice-terms-removed.handler';
import { ProformaLinkRemovedAuditHandler } from './finance/proforma-link-removed.handler';
import { ProformaLinkedAuditHandler } from './finance/proforma-linked.handler';
import { ProformaMoneyFreedAuditHandler } from './finance/proforma-money-freed.handler';
import { ReleaseUndoneAuditHandler } from './finance/release-undone.handler';
import { ShiftDayCorrectedAuditHandler } from './shift-scheduling/shift-day-corrected.handler';
import { ShiftProgramCancelledAuditHandler } from './shift-scheduling/shift-program-cancelled.handler';
import { ShiftProgramDefinedAuditHandler } from './shift-scheduling/shift-program-defined.handler';
import { ShiftProgramEditedAuditHandler } from './shift-scheduling/shift-program-edited.handler';

export const EventHandlers = [
  // identity
  UserRegisteredAuditHandler,
  UserDeletedAuditHandler,
  UserEditedAuditHandler,
  // products: materials, components and products
  MaterialRegisteredAuditHandler,
  MaterialEditedAuditHandler,
  MaterialDeletedAuditHandler,
  MaterialsImportedAuditHandler,
  MaterialImportRevertedAuditHandler,
  ComponentRegisteredAuditHandler,
  ComponentRenamedAuditHandler,
  ComponentDeletedAuditHandler,
  ProductRegisteredAuditHandler,
  ProductRenamedAuditHandler,
  ProductClassifiedAuditHandler,
  // products: the product tree
  ProductFullNameChangedAuditHandler,
  ProductFolderEditedAuditHandler,
  ProductDeletedAuditHandler,
  // products: what they are classified by (issue #149)
  ProductAttributeRegisteredAuditHandler,
  ProductAttributeRenamedAuditHandler,
  ProductAttributeDeletedAuditHandler,
  ProductAttributeValueAddedAuditHandler,
  ProductAttributeValueRenamedAuditHandler,
  ProductAttributeValueRemovedAuditHandler,
  ProductFamilyRegisteredAuditHandler,
  ProductFamilyEditedAuditHandler,
  ProductFamilyDeletedAuditHandler,
  ProductFamilyAllowedValuesChangedAuditHandler,
  ProductFamilyAttributeAddedAuditHandler,
  ProductFamilyAttributeRemovedAuditHandler,
  // products: temporary ones and their switch (issue #152)
  TemporaryProductRegisteredAuditHandler,
  TemporaryProductRegistrationEnabledAuditHandler,
  TemporaryProductRegistrationDisabledAuditHandler,
  // manufacturing-instructions: MIs (ADR 0011) and standard BOMs
  ManufacturingInstructionRegisteredAuditHandler,
  ManufacturingInstructionEditedAuditHandler,
  ManufacturingInstructionDeletedAuditHandler,
  StandardBomRegisteredAuditHandler,
  StandardBomEditedAuditHandler,
  StandardBomDeletedAuditHandler,
  // boms
  BomRegisteredAuditHandler,
  BomEditedAuditHandler,
  BomDeletedAuditHandler,
  BomApprovedAuditHandler,
  BomRejectedAuditHandler,
  BomReturnedToPendingAuditHandler,
  // boms: orders (issue #101)
  OrderDefinedAuditHandler,
  OrderMiCodeAddedAuditHandler,
  OrderEditedAuditHandler,
  OrderDeletedAuditHandler,
  // maintenance
  EquipmentRegisteredAuditHandler,
  EquipmentRenamedAuditHandler,
  EquipmentRetiredAuditHandler,
  EquipmentReactivatedAuditHandler,
  EquipmentDeletedAuditHandler,
  MaintenanceActivityRegisteredAuditHandler,
  MaintenanceActivityEditedAuditHandler,
  MaintenanceActivitySpecialtyAssignedAuditHandler,
  PmPlanItemAddedAuditHandler,
  PmPlanItemIntervalChangedAuditHandler,
  PmPlanItemDeactivatedAuditHandler,
  PmPlanItemDeletedAuditHandler,
  MaintenanceExecutionRecordedAuditHandler,
  MaintenanceExecutionDeletedAuditHandler,
  // maintenance: production QC (issue #119)
  QcActivityDefinedAuditHandler,
  QcActivityRenamedAuditHandler,
  QcActivityDeletedAuditHandler,
  QcActivityAssignedAuditHandler,
  QcActivityUnassignedAuditHandler,
  QcExecutionRecordedAuditHandler,
  QcExecutionDeletedAuditHandler,
  // finance: a pro-forma's commercial status (area 1). Its events exist only
  // while finance is on; with it off these handlers simply never fire.
  ProformaApprovedAuditHandler,
  ProformaSteppedBackAuditHandler,
  ProformaVoidedAuditHandler,
  ProformaClosedAuditHandler,
  ProformaReopenedAuditHandler,
  // finance, area 2: a save of a pro-forma's terms or delivery schedule.
  ProformaTermsRegisteredAuditHandler,
  ProformaTermsChangedAuditHandler,
  ProformaDeliveriesRegisteredAuditHandler,
  ProformaDeliveriesChangedAuditHandler,
  // finance, area 3: an invoice's conversion and its undo.
  InvoiceConvertedAuditHandler,
  ConversionUndoneAuditHandler,
  // finance, area 4: a customer account's writes.
  ReceiptAllocatedAuditHandler,
  AllocationUndoneAuditHandler,
  MovedToCreditAuditHandler,
  CreditMoveUndoneAuditHandler,
  CreditSpentAuditHandler,
  CreditSpendUndoneAuditHandler,
  ReceiptSetAsideAuditHandler,
  ChequeReturnedToUnpaidAuditHandler,
  ChequeAwaitingCollectionAuditHandler,
  ReturnDecidedAuditHandler,
  ReturnDecisionUndoneAuditHandler,
  ReceiptAllocatedToSalesAuditHandler,
  OpeningCreditSetAuditHandler,
  OpeningObligationsRecordedAuditHandler,
  OpeningObligationUndoneAuditHandler,
  // finance, area 3b: an invoice's own settlement terms.
  InvoiceTermsRegisteredAuditHandler,
  InvoiceTermsChangedAuditHandler,
  InvoiceTermsRemovedAuditHandler,
  // finance, area 7b: changes of agreement.
  ProformaLinkedAuditHandler,
  ProformaLinkRemovedAuditHandler,
  ProformaMoneyFreedAuditHandler,
  ReleaseUndoneAuditHandler,
  // shift-scheduling
  ShiftProgramDefinedAuditHandler,
  ShiftProgramEditedAuditHandler,
  ShiftProgramCancelledAuditHandler,
  ShiftDayCorrectedAuditHandler,
];
