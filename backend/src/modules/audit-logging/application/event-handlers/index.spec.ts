import { EventHandlers } from '@audit-logging/application/event-handlers';
import { BomApprovedAuditHandler } from '@audit-logging/application/event-handlers/boms/bom-approved.handler';
import { BomRejectedAuditHandler } from '@audit-logging/application/event-handlers/boms/bom-rejected.handler';
import { BomReturnedToPendingAuditHandler } from '@audit-logging/application/event-handlers/boms/bom-returned-to-pending.handler';
import { OrderDefinedAuditHandler } from '@audit-logging/application/event-handlers/boms/order-defined.handler';
import { OrderDeletedAuditHandler } from '@audit-logging/application/event-handlers/boms/order-deleted.handler';
import { OrderEditedAuditHandler } from '@audit-logging/application/event-handlers/boms/order-edited.handler';
import { OrderMiCodeAddedAuditHandler } from '@audit-logging/application/event-handlers/boms/order-mi-code-added.handler';
import { ManufacturingInstructionDeletedAuditHandler } from '@audit-logging/application/event-handlers/manufacturing-instructions/manufacturing-instruction-deleted.handler';
import { ManufacturingInstructionEditedAuditHandler } from '@audit-logging/application/event-handlers/manufacturing-instructions/manufacturing-instruction-edited.handler';
import { ManufacturingInstructionRegisteredAuditHandler } from '@audit-logging/application/event-handlers/manufacturing-instructions/manufacturing-instruction-registered.handler';
import { ComponentDeletedAuditHandler } from '@audit-logging/application/event-handlers/products/component-deleted.handler';
import { ComponentRegisteredAuditHandler } from '@audit-logging/application/event-handlers/products/component-registered.handler';
import { ComponentRenamedAuditHandler } from '@audit-logging/application/event-handlers/products/component-renamed.handler';
import { MaterialDeletedAuditHandler } from '@audit-logging/application/event-handlers/products/material-deleted.handler';
import { MaterialEditedAuditHandler } from '@audit-logging/application/event-handlers/products/material-edited.handler';
import { MaterialImportRevertedAuditHandler } from '@audit-logging/application/event-handlers/products/material-import-reverted.handler';
import { MaterialRegisteredAuditHandler } from '@audit-logging/application/event-handlers/products/material-registered.handler';
import { MaterialsImportedAuditHandler } from '@audit-logging/application/event-handlers/products/materials-imported.handler';
import { ProductClassifiedAuditHandler } from '@audit-logging/application/event-handlers/products/product-classified.handler';
import { TemporaryProductRegisteredAuditHandler } from '@audit-logging/application/event-handlers/products/temporary-product-registered.handler';
import { TemporaryProductRegistrationDisabledAuditHandler } from '@audit-logging/application/event-handlers/products/temporary-product-registration-disabled.handler';
import { TemporaryProductRegistrationEnabledAuditHandler } from '@audit-logging/application/event-handlers/products/temporary-product-registration-enabled.handler';
import { DOMAIN_EVENT_HANDLER_METADATA } from '@framework/application';
import { MaterialRegisteredByImport } from '@products/domain/events/material-registered-by-import.event';
import { MaterialRestoredBeforeImport } from '@products/domain/events/material-restored-before-import.event';
import { MaterialRevisedByImport } from '@products/domain/events/material-revised-by-import.event';
import { MaterialWithdrawnByImport } from '@products/domain/events/material-withdrawn-by-import.event';
import { MaterialsImported } from '@products/domain/events/materials-imported.event';

import { ConversionUndoneAuditHandler } from './finance/conversion-undone.handler';
import { InvoiceConvertedAuditHandler } from './finance/invoice-converted.handler';
import { InvoiceTermsChangedAuditHandler } from './finance/invoice-terms-changed.handler';
import { InvoiceTermsRegisteredAuditHandler } from './finance/invoice-terms-registered.handler';
import { InvoiceTermsRemovedAuditHandler } from './finance/invoice-terms-removed.handler';
import { OpeningObligationUndoneAuditHandler } from './finance/opening-obligation-undone.handler';
import { OpeningObligationsRecordedAuditHandler } from './finance/opening-obligations-recorded.handler';
import { ProformaApprovedAuditHandler } from './finance/proforma-approved.handler';
import { ProformaClosedAuditHandler } from './finance/proforma-closed.handler';
import { ProformaDeliveriesChangedAuditHandler } from './finance/proforma-deliveries-changed.handler';
import { ProformaDeliveriesRegisteredAuditHandler } from './finance/proforma-deliveries-registered.handler';
import { ProformaReopenedAuditHandler } from './finance/proforma-reopened.handler';
import { ProformaSteppedBackAuditHandler } from './finance/proforma-stepped-back.handler';
import { ProformaTermsChangedAuditHandler } from './finance/proforma-terms-changed.handler';
import { ProformaTermsRegisteredAuditHandler } from './finance/proforma-terms-registered.handler';
import { ProformaVoidedAuditHandler } from './finance/proforma-voided.handler';
import { ReceiptAllocatedToSalesAuditHandler } from './finance/receipt-allocated-to-sales.handler';
import { ReceiptSetAsideAuditHandler } from './finance/receipt-set-aside.handler';
import { EquipmentDeletedAuditHandler } from './maintenance/equipment-deleted.handler';
import { EquipmentReactivatedAuditHandler } from './maintenance/equipment-reactivated.handler';
import { EquipmentRegisteredAuditHandler } from './maintenance/equipment-registered.handler';
import { EquipmentRenamedAuditHandler } from './maintenance/equipment-renamed.handler';
import { EquipmentRetiredAuditHandler } from './maintenance/equipment-retired.handler';
import { MaintenanceActivityEditedAuditHandler } from './maintenance/maintenance-activity-edited.handler';
import { MaintenanceActivityRegisteredAuditHandler } from './maintenance/maintenance-activity-registered.handler';
import { MaintenanceActivitySpecialtyAssignedAuditHandler } from './maintenance/maintenance-activity-specialty-assigned.handler';
import { MaintenanceExecutionDeletedAuditHandler } from './maintenance/maintenance-execution-deleted.handler';
import { MaintenanceExecutionRecordedAuditHandler } from './maintenance/maintenance-execution-recorded.handler';
import { PmPlanItemAddedAuditHandler } from './maintenance/pm-plan-item-added.handler';
import { PmPlanItemDeactivatedAuditHandler } from './maintenance/pm-plan-item-deactivated.handler';
import { PmPlanItemDeletedAuditHandler } from './maintenance/pm-plan-item-deleted.handler';
import { PmPlanItemIntervalChangedAuditHandler } from './maintenance/pm-plan-item-interval-changed.handler';
import { QcActivityAssignedAuditHandler } from './maintenance/qc-activity-assigned.handler';
import { QcActivityDefinedAuditHandler } from './maintenance/qc-activity-defined.handler';
import { QcActivityDeletedAuditHandler } from './maintenance/qc-activity-deleted.handler';
import { QcActivityRenamedAuditHandler } from './maintenance/qc-activity-renamed.handler';
import { QcActivityUnassignedAuditHandler } from './maintenance/qc-activity-unassigned.handler';
import { QcExecutionDeletedAuditHandler } from './maintenance/qc-execution-deleted.handler';
import { QcExecutionRecordedAuditHandler } from './maintenance/qc-execution-recorded.handler';
import { ShiftDayCorrectedAuditHandler } from './shift-scheduling/shift-day-corrected.handler';
import { ShiftProgramCancelledAuditHandler } from './shift-scheduling/shift-program-cancelled.handler';
import { ShiftProgramDefinedAuditHandler } from './shift-scheduling/shift-program-defined.handler';
import { ShiftProgramEditedAuditHandler } from './shift-scheduling/shift-program-edited.handler';

// A handler missing from `EventHandlers` is never registered with Nest, so its
// event is silently not audited. Nothing else notices: each handler's own spec
// calls it directly.
describe('EventHandlers', () => {
  it('subscribes the audit trail to every material and component event', () => {
    expect(EventHandlers).toEqual(
      expect.arrayContaining([
        MaterialRegisteredAuditHandler,
        MaterialEditedAuditHandler,
        MaterialDeletedAuditHandler,
        ComponentRegisteredAuditHandler,
        ComponentRenamedAuditHandler,
        ComponentDeletedAuditHandler,
      ]),
    );
  });

  it('subscribes the audit trail to every daily-BOM review event', () => {
    expect(EventHandlers).toEqual(
      expect.arrayContaining([
        BomApprovedAuditHandler,
        BomRejectedAuditHandler,
        BomReturnedToPendingAuditHandler,
      ]),
    );
  });

  it('subscribes the audit trail to every order event', () => {
    expect(EventHandlers).toEqual(
      expect.arrayContaining([
        OrderDefinedAuditHandler,
        OrderMiCodeAddedAuditHandler,
        OrderEditedAuditHandler,
        OrderDeletedAuditHandler,
      ]),
    );
  });

  it('subscribes the audit trail to what a receipt is decided to be for', () => {
    expect(EventHandlers).toEqual(
      expect.arrayContaining([
        ReceiptAllocatedToSalesAuditHandler,
        ReceiptSetAsideAuditHandler,
      ]),
    );
  });

  it('subscribes the audit trail to the opening obligations’ events', () => {
    expect(EventHandlers).toEqual(
      expect.arrayContaining([
        OpeningObligationsRecordedAuditHandler,
        OpeningObligationUndoneAuditHandler,
      ]),
    );
  });

  it('subscribes the audit trail to every maintenance event', () => {
    expect(EventHandlers).toEqual(
      expect.arrayContaining([
        EquipmentRegisteredAuditHandler,
        EquipmentRenamedAuditHandler,
        EquipmentRetiredAuditHandler,
        MaintenanceActivityRegisteredAuditHandler,
        MaintenanceActivityEditedAuditHandler,
        MaintenanceActivitySpecialtyAssignedAuditHandler,
        PmPlanItemAddedAuditHandler,
        PmPlanItemIntervalChangedAuditHandler,
        PmPlanItemDeactivatedAuditHandler,
        MaintenanceExecutionRecordedAuditHandler,
        // issue #110
        EquipmentReactivatedAuditHandler,
        EquipmentDeletedAuditHandler,
        PmPlanItemDeletedAuditHandler,
        MaintenanceExecutionDeletedAuditHandler,
      ]),
    );
  });

  it('subscribes the audit trail to every production QC event', () => {
    expect(EventHandlers).toEqual(
      expect.arrayContaining([
        QcActivityDefinedAuditHandler,
        QcActivityRenamedAuditHandler,
        QcActivityDeletedAuditHandler,
        QcActivityAssignedAuditHandler,
        QcActivityUnassignedAuditHandler,
        QcExecutionRecordedAuditHandler,
        QcExecutionDeletedAuditHandler,
      ]),
    );
  });

  it('subscribes the audit trail to every MI event, a reordering of its components included', () => {
    expect(EventHandlers).toEqual(
      expect.arrayContaining([
        ManufacturingInstructionRegisteredAuditHandler,
        ManufacturingInstructionEditedAuditHandler,
        ManufacturingInstructionDeletedAuditHandler,
      ]),
    );
  });

  it('subscribes the audit trail to a material import and its reversion', () => {
    expect(EventHandlers).toEqual(
      expect.arrayContaining([
        MaterialsImportedAuditHandler,
        MaterialImportRevertedAuditHandler,
      ]),
    );
  });

  it('subscribes the audit trail to a product given a family', () => {
    expect(EventHandlers).toContain(ProductClassifiedAuditHandler);
  });

  it('subscribes the audit trail to temporary products and their switch', () => {
    expect(EventHandlers).toEqual(
      expect.arrayContaining([
        TemporaryProductRegisteredAuditHandler,
        TemporaryProductRegistrationEnabledAuditHandler,
        TemporaryProductRegistrationDisabledAuditHandler,
      ]),
    );
  });

  // One audit entry per import, none per material (issue #74): the import's
  // own `MaterialsImported`/`MaterialImportReverted` entry lists every change.
  it('subscribes the audit trail to every move of a pro-forma’s status', () => {
    expect(EventHandlers).toEqual(
      expect.arrayContaining([
        ProformaApprovedAuditHandler,
        ProformaSteppedBackAuditHandler,
        ProformaVoidedAuditHandler,
        ProformaClosedAuditHandler,
        ProformaReopenedAuditHandler,
      ]),
    );
  });

  it('subscribes the audit trail to every save of a pro-forma’s terms and deliveries', () => {
    expect(EventHandlers).toEqual(
      expect.arrayContaining([
        ProformaTermsRegisteredAuditHandler,
        ProformaTermsChangedAuditHandler,
        ProformaDeliveriesRegisteredAuditHandler,
        ProformaDeliveriesChangedAuditHandler,
      ]),
    );
  });

  it('subscribes the audit trail to an invoice’s conversion and its undo', () => {
    expect(EventHandlers).toEqual(
      expect.arrayContaining([
        InvoiceConvertedAuditHandler,
        ConversionUndoneAuditHandler,
      ]),
    );
  });

  it('subscribes the audit trail to every save and removal of an invoice’s own terms', () => {
    expect(EventHandlers).toEqual(
      expect.arrayContaining([
        InvoiceTermsRegisteredAuditHandler,
        InvoiceTermsChangedAuditHandler,
        InvoiceTermsRemovedAuditHandler,
      ]),
    );
  });

  it('subscribes the audit trail to every shift program and day correction event', () => {
    expect(EventHandlers).toEqual(
      expect.arrayContaining([
        ShiftProgramDefinedAuditHandler,
        ShiftProgramEditedAuditHandler,
        ShiftProgramCancelledAuditHandler,
        ShiftDayCorrectedAuditHandler,
      ]),
    );
  });

  it('subscribes nothing to the per-material events an import or its reversion records', () => {
    const subscribedEvents = EventHandlers.map(
      (handler): unknown =>
        Reflect.getMetadata(DOMAIN_EVENT_HANDLER_METADATA, handler) as unknown,
    );

    // The lookup itself works: the import's own event is subscribed.
    expect(subscribedEvents).toContain(MaterialsImported);
    expect(subscribedEvents).not.toEqual(
      expect.arrayContaining([MaterialRegisteredByImport]),
    );
    expect(subscribedEvents).not.toEqual(
      expect.arrayContaining([MaterialRevisedByImport]),
    );
    expect(subscribedEvents).not.toEqual(
      expect.arrayContaining([MaterialRestoredBeforeImport]),
    );
    expect(subscribedEvents).not.toEqual(
      expect.arrayContaining([MaterialWithdrawnByImport]),
    );
  });
});
