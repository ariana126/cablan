import { ShiftCalendarReader } from '@framework/application';
import { Global, Module } from '@nestjs/common';
import { CommandHandlers } from '@shift-scheduling/application/commands';
import { QueryHandlers } from '@shift-scheduling/application/queries';
import { ShiftCalendarLoader } from '@shift-scheduling/application/service/shift-calendar-loader';
import { ShiftDayCorrectionRepository } from '@shift-scheduling/domain/service/shift-day-correction.repository';
import { ShiftProgramRepository } from '@shift-scheduling/domain/service/shift-program.repository';
import { Controllers } from '@shift-scheduling/infrastructure/http/controllers';

import { PrismaShiftDayCorrectionRepository } from './persistence/shift-day-correction.repository';
import { PrismaShiftProgramRepository } from './persistence/shift-program.repository';
import { ShiftSchedulingShiftCalendarReader } from './shift-calendar-reader.binding';

// Global only to supply framework's `ShiftCalendarReader` to its consumers.
@Global()
@Module({
  controllers: [...Controllers],
  providers: [
    ...CommandHandlers,
    ...QueryHandlers,
    ShiftCalendarLoader,
    {
      provide: ShiftProgramRepository,
      useClass: PrismaShiftProgramRepository,
    },
    {
      provide: ShiftDayCorrectionRepository,
      useClass: PrismaShiftDayCorrectionRepository,
    },
    ShiftSchedulingShiftCalendarReader,
    {
      provide: ShiftCalendarReader,
      useExisting: ShiftSchedulingShiftCalendarReader,
    },
  ],
  exports: [ShiftCalendarReader],
})
export class ShiftSchedulingModule {}
