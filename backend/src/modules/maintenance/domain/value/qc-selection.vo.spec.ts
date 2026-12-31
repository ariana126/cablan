import { QcSelection } from './qc-selection.vo';

// Tehran (UTC+03:30) on Jalali 1405/07/01–03, which are 2026-09-23–25.
const GREGORIAN_DAY = { '01': '23', '02': '24', '03': '25' } as const;
const at = (day: keyof typeof GREGORIAN_DAY, time: string) =>
  new Date(`2026-09-${GREGORIAN_DAY[day]}T${time}:00.000+03:30`);

const after = (instant: Date) => new Date(instant.getTime() + 1);

const span = (start: Date, end: Date) => ({ start, end });

const MORNING_1 = span(at('01', '06:00'), at('01', '18:00'));
const NIGHT_1 = span(at('01', '18:00'), at('02', '06:00'));
const MORNING_2 = span(at('02', '06:00'), at('02', '18:00'));
const LATER = at('03', '20:00');

describe('QcSelection', () => {
  describe('of shift windows', () => {
    it('merges windows that touch into one stretch', () => {
      const sut = QcSelection.ofWindows([MORNING_1, NIGHT_1], LATER);

      expect(sut.stretches).toEqual([span(MORNING_1.start, NIGHT_1.end)]);
      expect(sut).toMatchObject({
        separate: false,
        to: NIGHT_1.end,
        endsNow: false,
      });
    });

    it('keeps windows with time between them apart', () => {
      const sut = QcSelection.ofWindows([MORNING_1, MORNING_2], LATER);

      expect(sut.stretches).toEqual([MORNING_1, MORNING_2]);
      expect(sut).toMatchObject({ separate: true, to: MORNING_2.end });
      expect(sut.from).toEqual(MORNING_1.start);
    });

    it('puts the stretches in time order', () => {
      const sut = QcSelection.ofWindows([MORNING_2, MORNING_1], LATER);

      expect(sut.stretches).toEqual([MORNING_1, MORNING_2]);
      expect(sut.to).toEqual(MORNING_2.end);
    });

    it('ends where the latest window ends, not the one starting last', () => {
      const contained = span(at('01', '08:00'), at('01', '10:00'));

      const sut = QcSelection.ofWindows(
        [MORNING_1, contained],
        at('01', '12:00'),
      );

      expect(sut).toMatchObject({ to: at('01', '12:00'), endsNow: true });
    });

    it('ends a running window just after now, so that now is inside it', () => {
      const now = at('01', '10:00');

      const sut = QcSelection.ofWindows([MORNING_1], now);

      expect(sut.stretches).toEqual([span(MORNING_1.start, after(now))]);
      expect(sut).toMatchObject({ to: now, endsNow: true });
      expect(sut.stretchOf(now)).toBe(0);
    });

    it('takes a window starting exactly now as running', () => {
      const now = MORNING_1.start;

      const sut = QcSelection.ofWindows([MORNING_1], now);

      expect(sut.stretches).toEqual([span(now, after(now))]);
      expect(sut).toMatchObject({ to: now, endsNow: true });
    });

    it('keeps the end of a window that ends exactly now', () => {
      const sut = QcSelection.ofWindows([MORNING_1], MORNING_1.end);

      expect(sut.stretches).toEqual([MORNING_1]);
      expect(sut).toMatchObject({ to: MORNING_1.end, endsNow: false });
    });

    it('drops a window starting after now, the selection still ending now', () => {
      const now = at('01', '20:00');

      const sut = QcSelection.ofWindows([MORNING_1, MORNING_2], now);

      expect(sut.stretches).toEqual([MORNING_1]);
      expect(sut).toMatchObject({ separate: false, to: now, endsNow: true });
    });

    it('has no stretch and ends now when there is no window', () => {
      const sut = QcSelection.ofWindows([], LATER);

      expect(sut.stretches).toEqual([]);
      expect(sut).toMatchObject({
        separate: false,
        to: LATER,
        from: LATER,
        endsNow: false,
      });
    });
  });

  it('is a range asked for as one stretch that includes its end', () => {
    const from = at('01', '00:00');
    const to = at('01', '23:59');

    const sut = QcSelection.ofRange(from, to);

    expect(sut.stretches).toEqual([span(from, after(to))]);
    expect(sut).toMatchObject({ from, to, separate: false, endsNow: false });
  });

  it('is the last hours up to and including now', () => {
    const sut = QcSelection.lastHours(24, LATER);

    expect(sut.stretches).toEqual([span(at('02', '20:00'), after(LATER))]);
    expect(sut).toMatchObject({ to: LATER, endsNow: true });
  });

  it('places an instant in its stretch, each start included and each end excluded', () => {
    const sut = QcSelection.ofWindows([MORNING_1, MORNING_2], LATER);

    expect(sut.stretchOf(MORNING_1.start)).toBe(0);
    expect(sut.stretchOf(MORNING_2.start)).toBe(1);
    expect(sut.stretchOf(MORNING_1.end)).toBeNull();
    expect(sut.stretchOf(at('01', '20:00'))).toBeNull();
  });
});
