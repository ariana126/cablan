import { Identity, Role } from '@framework/domain';

import { StandardBomWeightInput } from '../register-standard-bom/register-standard-bom.command';

// `editorRole` is the acting user's current role, looked up by the controller
// through `UserRoleProvider` (`null` for an unknown user): the System Admin
// may correct a standard BOM in use (issue #126) without confirmation, anyone
// else may not. Every field after it is optional: `undefined` means "leave
// unchanged". Its MI is fixed at registration, and its lines are its MI's, so
// an edit sends only weights for them.
export class EditStandardBomCommand {
  constructor(
    public readonly standardBomId: Identity,
    public readonly editorRole: Role | null,
    public readonly description?: string,
    public readonly active?: boolean,
    public readonly weights?: readonly StandardBomWeightInput[],
    /** Its own MI sent again is no change; any other is refused. */
    public readonly manufacturingInstructionId?: Identity,
  ) {}
}
