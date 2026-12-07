import { DomainException } from '@framework/domain';

// Thrown when the System Admin's correction of an MI's composition (issue
// #136) has two entries stand for one current line — kept by `id` and
// replaced by `replacesId` at once, or replaced twice — for a component, or
// for a material within one component. `entryId` is that line's id. A 400
// `mi-composition-entry-claimed-twice`: the request's own content
// contradicts itself.
export class MiCompositionEntryClaimedTwice extends DomainException {
  private constructor(
    message: string,
    public readonly entryId: string,
  ) {
    super(message);
  }

  public static forComponent(id: string): MiCompositionEntryClaimedTwice {
    return new MiCompositionEntryClaimedTwice(
      `Component ${id} of the manufacturing instruction is kept or replaced by more than one entry`,
      id,
    );
  }

  public static forMaterial(id: string): MiCompositionEntryClaimedTwice {
    return new MiCompositionEntryClaimedTwice(
      `Material ${id} of a component is kept or replaced by more than one entry`,
      id,
    );
  }
}
