import { Identity } from '@framework/domain';
import { MaterialUsage } from '@products/domain/service/material-usage';

/** A `MaterialUsage` for unit specs: the materials it was told are in use. */
export class InMemoryMaterialUsage extends MaterialUsage {
  private readonly used = new Set<string>();

  use(materialId: Identity): void {
    this.used.add(materialId.asString());
  }

  anyInUse(materialIds: readonly Identity[]): Promise<boolean> {
    return Promise.resolve(
      materialIds.some((id) => this.used.has(id.asString())),
    );
  }
}
