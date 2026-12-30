import { ShiftProgramStatus } from '@shift-scheduling/domain/service/shift-calendar';
import { ShiftProgramKind } from '@shift-scheduling/domain/shift-program.aggregate';

export interface ShiftReadModel {
  /** «صبح», «عصر», «شب», «تعطیل», or a custom name. */
  readonly name: string;
  readonly from: string;
  readonly to: string;
}

export interface ShiftProgramReadModel {
  readonly id: string;
  readonly name: string;
  readonly kind: ShiftProgramKind;
  readonly startsAt: Date;
  readonly cycleDays: number;
  readonly status: ShiftProgramStatus;
  /** One per cycle day; its shifts as defined, without the gaps. */
  readonly days: readonly { readonly shifts: readonly ShiftReadModel[] }[];
}
