import { SampledComponentInput } from '@boms/application/commands/bom-component.input';
import { OrderNumber } from '@boms/domain/value/order-number.vo';
import { SampleLength } from '@boms/domain/value/sample-length.vo';
import { TrackingNumber } from '@boms/domain/value/tracking-number.vo';

// Carries the standard BOM's business MI code as a plain string, not an
// `Identity` and not `manufacturing-instructions`' own `MiCode` value object: `boms` must
// not import `manufacturing-instructions`' domain layer, only the query + read-model pair
// the dependency-cruiser exception whitelists (see
// `BomCompositionFactory`/src/modules/boms/CLAUDE.md). It must be one of the
// order's MI codes (issue #101), and may be left out when the order has
// exactly one. `BomCompositionFactory` resolves it to the standard BOM's
// actual id, which is what ends up fixed onto the registered `Bom` as
// `standardBomId`.
export class RegisterBomCommand {
  constructor(
    public readonly standardBomMiCode: string | undefined,
    public readonly orderNumber: OrderNumber,
    public readonly trackingNumber: TrackingNumber,
    public readonly description: string | undefined,
    // The length of the sample weighed and its lines' sample weights (issue
    // #143), from which the daily BOM computes its weights per metre.
    public readonly sampleLength: SampleLength,
    public readonly sample: SampledComponentInput[],
    // The acting user's display name, resolved by `BomController.register()`
    // through `DisplayNameProvider` from the `@CurrentUser()` id — cloned onto
    // the registered `Bom` as `registeredBy`, immutable afterwards. See
    // src/modules/boms/CLAUDE.md.
    public readonly registeredBy: string,
  ) {}
}
