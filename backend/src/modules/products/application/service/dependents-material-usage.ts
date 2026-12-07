import { RecordDependencies } from '@framework/application';
import { Identity } from '@framework/domain';
import { MaterialUsage } from '@products/domain/service/material-usage';

/**
 * Issue #94's dependents as the answer to "is this material in use": a
 * material any record references — an MI's recipe, a standard or a daily
 * BOM — is in use, whichever module holds the reference.
 */
export class DependentsMaterialUsage extends MaterialUsage {
  constructor(private readonly recordDependencies: RecordDependencies) {
    super();
  }

  async anyInUse(materialIds: readonly Identity[]): Promise<boolean> {
    for (const id of materialIds) {
      const dependents = await this.recordDependencies.dependentsOf({
        type: 'Material',
        id: id.asString(),
      });
      if (dependents.length > 0) return true;
    }
    return false;
  }
}
