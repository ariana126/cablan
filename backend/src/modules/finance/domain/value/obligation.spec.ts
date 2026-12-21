import { CalendarDate } from './calendar-date.vo';
import { Obligation } from './obligation';

const AT = new Date('2026-12-07T06:30:00.000Z');
const LATER = new Date('2026-12-08T06:30:00.000Z');

function derived(): Obligation {
  return Obligation.derived({
    termPosition: 0,
    termTitle: 'پیش‌پرداخت',
    kind: 'firm',
    amount: 49_776_000n,
    dueDate: CalendarDate.fromString('2026-12-06'),
    methods: ['cash'],
  });
}

describe('Obligation', () => {
  it('is derived active, with an identity of its own', () => {
    const sut = derived();

    expect(sut.state).toBe('active');
    expect(sut.outReason).toBeNull();
    expect(sut.id.equals(derived().id)).toBe(false);
  });

  it('goes out with what took it out, when, and by which write', () => {
    const sut = derived();

    sut.takeOut('closed', AT, 4);

    expect(sut.state).toBe('out');
    expect(sut.outReason).toBe('closed');
    expect(sut.outAt).toBe(AT);
    expect(sut.outVersion).toBe(4);
  });

  it('cannot be taken out twice, keeping what first took it out', () => {
    const sut = derived();
    sut.takeOut('closed', AT, 4);

    expect(() => sut.takeOut('voided', LATER, 5)).toThrow(Error);
    expect(sut.outReason).toBe('closed');
    expect(sut.outVersion).toBe(4);
  });

  it('re-dated, is a new active obligation for the same term and amount', () => {
    const sut = derived();
    const dueDate = CalendarDate.fromString('2027-01-05');

    const redated = sut.redatedTo(dueDate);

    expect(redated.id.equals(sut.id)).toBe(false);
    expect(redated.state).toBe('active');
    expect(redated.dueDate).toBe(dueDate);
    expect(redated.termTitle).toBe('پیش‌پرداخت');
    expect(redated.amount).toBe(49_776_000n);
  });

  it('read back from the store keeps its identity', () => {
    const sut = derived();
    sut.takeOut('voided', AT, 3);

    const read = Obligation.fromPersistence({
      id: sut.id.asString(),
      termPosition: sut.termPosition,
      termTitle: sut.termTitle,
      kind: sut.kind,
      amount: sut.amount,
      dueDate: sut.dueDate,
      methods: sut.methods,
      state: sut.state,
      outReason: sut.outReason,
      outAt: sut.outAt,
      outVersion: sut.outVersion,
    });

    expect(read.equals(sut)).toBe(true);
    expect(read.state).toBe('out');
    expect(() => read.takeOut('closed', LATER, 4)).toThrow(Error);
  });
});
