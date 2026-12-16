import { TemporaryProductRegistrationDisabled } from './events/temporary-product-registration-disabled.event';
import { TemporaryProductRegistrationEnabled } from './events/temporary-product-registration-enabled.event';
import { TemporaryProductRegistrationOff } from './exceptions/temporary-product-registration-off.exception';
import { TemporaryProductRegistration } from './temporary-product-registration.aggregate';

const switchedOn = (lastNumber = 0) =>
  TemporaryProductRegistration.fromPersistence(true, lastNumber);

describe('TemporaryProductRegistration', () => {
  it('is off until someone switches it on', () => {
    expect(TemporaryProductRegistration.initial().isEnabled()).toBe(false);
  });

  it('is switched on, recorded once', () => {
    const sut = TemporaryProductRegistration.initial();

    sut.enable();
    sut.enable();

    expect(sut.isEnabled()).toBe(true);
    expect(sut.releaseEvents()).toEqual([
      new TemporaryProductRegistrationEnabled(sut.id.asString()),
    ]);
  });

  it('is switched off, recorded once', () => {
    const sut = switchedOn();

    sut.disable();
    sut.disable();

    expect(sut.isEnabled()).toBe(false);
    expect(sut.releaseEvents()).toEqual([
      new TemporaryProductRegistrationDisabled(sut.id.asString()),
    ]);
  });

  it.each([
    ['nothing was issued and none is held', 0, 0, 'TMP-1'],
    ['a higher one is held than was issued', 2, 253, 'TMP-254'],
    ['the last one issued is no longer held', 7, 3, 'TMP-8'],
  ])('when %s, issues the next number', (_, last, held, expected) => {
    expect(switchedOn(last).issueCode(held).asString()).toBe(expected);
  });

  it('never issues a number twice', () => {
    const sut = switchedOn();

    sut.issueCode(4);

    expect(sut.issueCode(0).asString()).toBe('TMP-6');
    expect(sut.lastNumber()).toBe(6);
  });

  it('keeps the last number through being switched off and on', () => {
    const sut = switchedOn(9);

    sut.disable();
    sut.enable();

    expect(sut.issueCode(0).asString()).toBe('TMP-10');
  });

  it('issues nothing while it is off', () => {
    const sut = TemporaryProductRegistration.fromPersistence(false, 3);

    expect(() => sut.issueCode(5)).toThrow(
      TemporaryProductRegistrationOff.create(),
    );
    expect(() => sut.assertEnabled()).toThrow(
      TemporaryProductRegistrationOff.create(),
    );
    expect(sut.lastNumber()).toBe(3);
  });
});
