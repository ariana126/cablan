import { FeatureFlags } from './feature-flags';

describe('FeatureFlags', () => {
  it('turns finance on with FINANCE_ENABLED=true', () => {
    expect(
      FeatureFlags.fromEnvironment({ FINANCE_ENABLED: 'true' }).finance,
    ).toBe(true);
  });

  it.each([undefined, '', 'false'])(
    'leaves finance off with FINANCE_ENABLED=%p',
    (value) => {
      expect(
        FeatureFlags.fromEnvironment({ FINANCE_ENABLED: value }).finance,
      ).toBe(false);
    },
  );

  it('refuses a FINANCE_ENABLED that is neither true nor false', () => {
    expect(() =>
      FeatureFlags.fromEnvironment({ FINANCE_ENABLED: 'yes' }),
    ).toThrow('FINANCE_ENABLED must be "true" or "false", not "yes"');
  });
});
