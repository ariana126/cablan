import { BomComponentLine } from './bom-component-line.vo';
import { FieldEditChange } from './bom-edit-change';
import { SampleLength } from './sample-length.vo';

/**
 * What an edit does to a daily BOM's sample length (issue #143): the length
 * it holds and the one the edit typed, if any. A typed length that differs
 * is a correction — one `sampleLength` change, read first among an edit's
 * change lines. It rescales the measured weights only when the daily BOM had
 * a length to rescale from; one registered without a length is simply given
 * one.
 */
export class SampleLengthCorrection {
  private constructor(
    private readonly previous: SampleLength | null,
    // The typed length when it corrects `previous`; null when it keeps it.
    private readonly corrected: SampleLength | null,
  ) {}

  static of(
    stored: SampleLength | null,
    typed: SampleLength | undefined,
  ): SampleLengthCorrection {
    const keeps =
      typed === undefined || (stored !== null && stored.equals(typed));
    return new SampleLengthCorrection(stored, keeps ? null : typed);
  }

  /** Whether the edit's weights follow the corrected length. */
  public rescales(): boolean {
    return this.previous !== null && this.corrected !== null;
  }

  /** `components`' weights per metre, rescaled to the corrected length. */
  public rescaled(components: BomComponentLine[]): BomComponentLine[] {
    if (this.previous === null || this.corrected === null) {
      return components;
    }
    const { previous, corrected } = this;
    return components.map((component) =>
      component.rescaled(previous, corrected),
    );
  }

  /** The length the daily BOM holds after the edit. */
  public lengthAfter(): SampleLength | null {
    return this.corrected ?? this.previous;
  }

  /** The edit's sample-length change: one, or none when the length is kept. */
  public changes(): FieldEditChange[] {
    if (this.corrected === null) {
      return [];
    }
    return [
      {
        kind: 'field',
        field: 'sampleLength',
        previousValue: this.previous?.toString() ?? '',
        newValue: this.corrected.toString(),
      },
    ];
  }
}
