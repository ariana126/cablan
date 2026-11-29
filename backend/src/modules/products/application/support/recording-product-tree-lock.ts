import { Identity } from '@framework/domain';
import { ProductTreeLock } from '@products/application/service/product-tree-lock';

// Notes the locks a handler asked for, in order — `structure:shared`,
// `structure:exclusive` and `parent:<id>` (`parent:root` for the root) — so a
// spec can tell what a write serialises on. `refuseStructure()` makes the
// structure lock fail, which tells a spec whether a handler took it before
// reading anything: it then fails with `REFUSED`, not with what a read would
// have refused. That the locks serialise is the integration suite's to prove.
export class RecordingProductTreeLock extends ProductTreeLock {
  static readonly REFUSED = 'structure lock refused (spec)';

  readonly taken: string[] = [];
  private refusing = false;

  refuseStructure(): void {
    this.refusing = true;
  }

  lockParents(parentIds: readonly (Identity | null)[]): Promise<void> {
    this.taken.push(
      ...parentIds.map((id) => `parent:${id?.asString() ?? 'root'}`),
    );
    return Promise.resolve();
  }

  lockStructureShared(): Promise<void> {
    return this.structure('shared');
  }

  lockStructureExclusive(): Promise<void> {
    return this.structure('exclusive');
  }

  private structure(mode: 'shared' | 'exclusive'): Promise<void> {
    if (this.refusing) {
      return Promise.reject(new Error(RecordingProductTreeLock.REFUSED));
    }
    this.taken.push(`structure:${mode}`);
    return Promise.resolve();
  }
}
