import { EntityRepository } from '@framework/domain';

import { ShiftProgram } from '../shift-program.aggregate';

export abstract class ShiftProgramRepository extends EntityRepository<ShiftProgram> {
  /**
   * Every program, in the order they were defined: `ShiftCalendar` settles two
   * programs that start together by it.
   */
  abstract list(): Promise<ShiftProgram[]>;

  /** Removes a cancelled program, dispatching its released events. */
  abstract delete(program: ShiftProgram): Promise<void>;
}
