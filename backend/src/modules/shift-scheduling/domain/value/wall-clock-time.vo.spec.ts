import { WallClockTime } from './wall-clock-time.vo';

describe('WallClockTime', () => {
  it.each(['00:00', '06:05', '23:59'])('%s is a time of day', (text) => {
    expect(WallClockTime.fromString(text).asString()).toBe(text);
  });

  it.each(['24:00', '6:00', '12:60', '', '06:00:00', '۰۶:۰۰'])(
    '%p is not a time of day',
    (text) => {
      expect(() => WallClockTime.fromString(text)).toThrow('HH:mm');
    },
  );

  it('an instant is read on the Tehran clock', () => {
    const sut = WallClockTime.inTehranOf(new Date('2027-01-01T20:45:00Z'));

    expect(sut.asString()).toBe('00:15');
  });
});
