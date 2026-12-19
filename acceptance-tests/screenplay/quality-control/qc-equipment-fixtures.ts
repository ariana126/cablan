import { d, Task } from '@serenity-js/core';
import { RegisterEquipmentUnlessRegistered } from '../maintenance-management/equipment';
import { DefineQcActivityUnlessDefined } from './qc-activity';
import { AssignQcActivity } from './qc-assignment';

/** The activity every fixture equipment gets — the one recording-qc-execution's background defines. */
const FIXTURE_QC_ACTIVITY = 'بازرسی ابعادی';

/** The fixture equipment's names: «دستگاه 1» … «دستگاه N», none of them a name the specs use. */
const fixtureEquipmentName = (index: number) => `دستگاه ${index + 1}`;

/**
 * «اینکه N تجهیز با فعالیت QC تخصیص داده شده در سیستم ثبت شده باشد» (issue #160) — N in-service
 * equipment, each with one QC activity assigned, so `/qc-inspection` lists N sections: several
 * screens' worth on a phone. Registered and assigned over the API, each only unless it already is,
 * so the precondition holds however much a background already registered.
 */
export const RegisterEquipmentWithAnAssignedQcActivity = (
  count: number,
): Task =>
  Task.where(
    d`#actor registers ${count} equipment, each with an assigned QC activity`,
    DefineQcActivityUnlessDefined(FIXTURE_QC_ACTIVITY),
    ...Array.from({ length: count }, (_, index) => [
      RegisterEquipmentUnlessRegistered(fixtureEquipmentName(index)),
      AssignQcActivity.unlessAssigned(
        FIXTURE_QC_ACTIVITY,
        fixtureEquipmentName(index),
      ),
    ]).flat(),
  );
