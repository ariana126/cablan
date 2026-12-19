import { Identity } from '@framework/domain';
import { OperatingHours } from '@maintenance/domain/value/operating-hours.vo';

/** One ticked plan item of a submission, with its own notes and hours if any. */
export interface PmItemToRecord {
  readonly planItemId: Identity;
  readonly notes: string | undefined;
  readonly operatingHours: OperatingHours | null;
}

// Several PM plan items of one equipment done now, by the signed-in user,
// after a scan of its QR (issue #161): `performedById` is the controller's
// `@CurrentUser()` and the time the clock's, never the body's.
// `submissionId` is the client's id for this «ثبت انجام», reused when it is
// sent again. The items come in the order ticked, each at most once (the DTO
// refuses a repeated one).
export class RecordMaintenanceExecutionsCommand {
  constructor(
    public readonly equipmentId: Identity,
    public readonly performedById: Identity,
    public readonly submissionId: Identity,
    public readonly items: readonly PmItemToRecord[],
  ) {}
}
