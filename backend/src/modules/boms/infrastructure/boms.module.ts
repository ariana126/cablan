import { CommandHandlers } from '@boms/application/commands';
import { QueryHandlers } from '@boms/application/queries';
import { BomCompositionFactory } from '@boms/application/service/bom-composition.factory';
import { BomDashboardRepository } from '@boms/application/service/bom-dashboard.repository';
import { BomReportRepository } from '@boms/application/service/bom-report.repository';
import { ManufacturingInstructionLookup } from '@boms/application/service/manufacturing-instruction-lookup';
import { OrderReadRepository } from '@boms/application/service/order-read.repository';
import { ShiftWindowsResolver } from '@boms/application/service/shift-windows-resolver';
import { StandardBomWeights } from '@boms/application/service/standard-bom-weights';
import { BomRepository } from '@boms/domain/service/bom.repository';
import { OrderRepository } from '@boms/domain/service/order.repository';
import { Controllers } from '@boms/infrastructure/http/controllers';
import { RecordDependenciesModule } from '@framework/infrastructure';
import { Module } from '@nestjs/common';

import { PrismaBomRepository } from './persistence/bom.repository';
import { PrismaBomDashboardRepository } from './persistence/bom-dashboard.repository';
import { PrismaBomReportRepository } from './persistence/bom-report.repository';
import { PrismaBomsCompositionChangePropagator } from './persistence/boms-composition-change.propagator';
import { PrismaBomsCompositionOrderPropagator } from './persistence/boms-composition-order.propagator';
import { PrismaBomsCorrectionPropagator } from './persistence/boms-correction.propagator';
import { PrismaBomsDependentsProbe } from './persistence/boms-dependents.probe';
import { PrismaBomsStandardBomPinPropagator } from './persistence/boms-standard-bom-pin.propagator';
import { PrismaOrderRepository } from './persistence/order.repository';
import { PrismaOrderReadRepository } from './persistence/order-read.repository';

// No import of `ManufacturingInstructionsModule` here, mirroring how `ManufacturingInstructionsModule`
// itself doesn't import `ProductsModule` for the same cross-module QueryBus
// reason: `CqrsModule.forRoot()` is
// `@Global()` (see `AppModule`), and its handler discovery scans every
// provider reachable from the root module, not just this module's own
// `imports`. As long as `ManufacturingInstructionsModule` is mounted somewhere in the app
// — it already is, in `AppModule` — `GetManufacturingInstructionByMiCodeHandler` resolves
// on the `QueryBus` from here regardless. Importing `ManufacturingInstructionsModule`
// directly would also trip `.dependency-cruiser.cjs`'s `modules-isolated`
// rule, which has no exception carved out for module-to-module NestJS
// `imports`, only for the narrow composition-factory file reuse.
@Module({
  // `RecordDependencies` for the edit/delete guards (issue #94).
  imports: [RecordDependenciesModule],
  controllers: [...Controllers],
  providers: [
    // Which of this module's records reference another (issue #94) —
    // found by `RecordDependenciesModule`, never named by framework.
    PrismaBomsDependentsProbe,
    // Where this module's snapshots of a corrected name are rewritten
    // (issue #110) — found by `RecordDependenciesModule` the same way.
    PrismaBomsCorrectionPropagator,
    PrismaBomsCompositionOrderPropagator,
    PrismaBomsCompositionChangePropagator,
    // Late pinning (ADR 0011): the application's one
    // `StandardBomPinPropagator`, which `RecordDependenciesModule` hands
    // `manufacturing-instructions` as the port.
    PrismaBomsStandardBomPinPropagator,
    ...CommandHandlers,
    ...QueryHandlers,
    BomCompositionFactory,
    StandardBomWeights,
    ManufacturingInstructionLookup,
    ShiftWindowsResolver,
    {
      provide: BomRepository,
      useClass: PrismaBomRepository,
    },
    { provide: OrderRepository, useClass: PrismaOrderRepository },
    { provide: OrderReadRepository, useClass: PrismaOrderReadRepository },
    {
      provide: BomReportRepository,
      useClass: PrismaBomReportRepository,
    },
    {
      provide: BomDashboardRepository,
      useClass: PrismaBomDashboardRepository,
    },
  ],
  // For `BomsTestingModule` (test stack only), which registers legacy daily
  // BOMs through them.
  exports: [BomRepository, BomCompositionFactory],
})
export class BomsModule {}
