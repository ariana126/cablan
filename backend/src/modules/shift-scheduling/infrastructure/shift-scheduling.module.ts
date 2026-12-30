import { Module } from '@nestjs/common';
import { CommandHandlers } from '@shift-scheduling/application/commands';
import { QueryHandlers } from '@shift-scheduling/application/queries';
import { ShiftCalendarReader } from '@shift-scheduling/application/service/shift-calendar-reader';
import { ShiftDayCorrectionRepository } from '@shift-scheduling/domain/service/shift-day-correction.repository';
import { ShiftProgramRepository } from '@shift-scheduling/domain/service/shift-program.repository';
import { Controllers } from '@shift-scheduling/infrastructure/http/controllers';

import { PrismaShiftDayCorrectionRepository } from './persistence/shift-day-correction.repository';
import { PrismaShiftProgramRepository } from './persistence/shift-program.repository';

@Module({
  controllers: [...Controllers],
  providers: [
    ...CommandHandlers,
    ...QueryHandlers,
    ShiftCalendarReader,
    {
      provide: ShiftProgramRepository,
      useClass: PrismaShiftProgramRepository,
    },
    {
      provide: ShiftDayCorrectionRepository,
      useClass: PrismaShiftDayCorrectionRepository,
    },
  ],
})
export class ShiftSchedulingModule {}
