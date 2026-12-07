import { RecordDependenciesModule } from '@framework/infrastructure';
import { CommandHandlers } from '@manufacturing-instructions/application/commands';
import { QueryHandlers } from '@manufacturing-instructions/application/queries';
import { ManufacturingInstructionReadRepository } from '@manufacturing-instructions/application/service/manufacturing-instruction-read.repository';
import { MiCompositionFactory } from '@manufacturing-instructions/application/service/mi-composition.factory';
import { StandardBomReadRepository } from '@manufacturing-instructions/application/service/standard-bom-read.repository';
import { StandardBomReportRepository } from '@manufacturing-instructions/application/service/standard-bom-report.repository';
import { ManufacturingInstructionRepository } from '@manufacturing-instructions/domain/service/manufacturing-instruction.repository';
import { StandardBomRepository } from '@manufacturing-instructions/domain/service/standard-bom.repository';
import { Controllers } from '@manufacturing-instructions/infrastructure/http/controllers';
import { Module } from '@nestjs/common';

import { PrismaManufacturingInstructionRepository } from './persistence/manufacturing-instruction.repository';
import { PrismaManufacturingInstructionReadRepository } from './persistence/manufacturing-instruction-read.repository';
import { PrismaManufacturingInstructionsCompositionChangePropagator } from './persistence/manufacturing-instructions-composition-change.propagator';
import { PrismaManufacturingInstructionsCompositionOrderPropagator } from './persistence/manufacturing-instructions-composition-order.propagator';
import { PrismaManufacturingInstructionsCorrectionPropagator } from './persistence/manufacturing-instructions-correction.propagator';
import { PrismaManufacturingInstructionsDependentsProbe } from './persistence/manufacturing-instructions-dependents.probe';
import { PrismaStandardBomRepository } from './persistence/standard-bom.repository';
import { PrismaStandardBomReadRepository } from './persistence/standard-bom-read.repository';
import { PrismaStandardBomReportRepository } from './persistence/standard-bom-report.repository';

@Module({
  // `RecordDependencies` for the edit/delete guards (issue #94), and the
  // `StandardBomPinPropagator` late pinning goes through (ADR 0011) — bound
  // there to the one `boms` provides, so this module never imports `boms`.
  imports: [RecordDependenciesModule],
  controllers: [...Controllers],
  providers: [
    // Which of this module's records reference another (issue #94) —
    // found by `RecordDependenciesModule`, never named by framework.
    PrismaManufacturingInstructionsDependentsProbe,
    // Where this module's snapshots of a corrected name, and its copies of
    // an MI's composition, are rewritten (issues #110, #122, #136) — found
    // by `RecordDependenciesModule` the same way.
    PrismaManufacturingInstructionsCorrectionPropagator,
    PrismaManufacturingInstructionsCompositionOrderPropagator,
    PrismaManufacturingInstructionsCompositionChangePropagator,
    ...CommandHandlers,
    ...QueryHandlers,
    MiCompositionFactory,
    {
      provide: ManufacturingInstructionRepository,
      useClass: PrismaManufacturingInstructionRepository,
    },
    {
      provide: StandardBomRepository,
      useClass: PrismaStandardBomRepository,
    },
    {
      provide: ManufacturingInstructionReadRepository,
      useClass: PrismaManufacturingInstructionReadRepository,
    },
    {
      provide: StandardBomReadRepository,
      useClass: PrismaStandardBomReadRepository,
    },
    {
      provide: StandardBomReportRepository,
      useClass: PrismaStandardBomReportRepository,
    },
  ],
})
export class ManufacturingInstructionsModule {}
