import { Identity } from '@framework/domain';

import { BomComponentLine } from './bom-component-line.vo';
import { BomMaterialLine } from './bom-material-line.vo';
import { SampleLength } from './sample-length.vo';
import { SampleLengthCorrection } from './sample-length-correction';
import { Weight } from './weight.vo';

const cm = (centimetres: number) => SampleLength.ofCentimetres(centimetres);
const core = Identity.new();
const copper = Identity.new();

function coreWith(copperGrams: number): BomComponentLine[] {
  return [
    BomComponentLine.of(core, 'مغزی', [
      BomMaterialLine.of(copper, 'مسی', Weight.ofGrams(copperGrams)),
    ]),
  ];
}

describe('SampleLengthCorrection', () => {
  it('a length corrected on a daily BOM that had one rescales its weights in proportion', () => {
    const sut = SampleLengthCorrection.of(cm(50), cm(25));

    expect(sut.rescales()).toBe(true);
    expect(sut.rescaled(coreWith(3))).toEqual(coreWith(6));
  });

  it('a length corrected reads as one sample-length change, from the old length to the new', () => {
    expect(SampleLengthCorrection.of(cm(50), cm(25)).changes()).toEqual([
      {
        kind: 'field',
        field: 'sampleLength',
        previousValue: '50',
        newValue: '25',
      },
    ]);
  });

  it('a length given to a daily BOM without one is stored, rescaling nothing', () => {
    const sut = SampleLengthCorrection.of(null, cm(25));

    expect(sut.rescales()).toBe(false);
    expect(sut.lengthAfter()).toEqual(cm(25));
    expect(sut.changes()).toEqual([
      {
        kind: 'field',
        field: 'sampleLength',
        previousValue: '',
        newValue: '25',
      },
    ]);
  });

  it.each([
    ['resent unchanged', cm(50)],
    ['left out', undefined],
  ])('a length %s is no correction', (_case, typed) => {
    const sut = SampleLengthCorrection.of(cm(50), typed);

    expect(sut.rescales()).toBe(false);
    expect(sut.changes()).toEqual([]);
    expect(sut.lengthAfter()).toEqual(cm(50));
  });
});
