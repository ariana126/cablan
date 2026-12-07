import { StandardBomRegistrationOrder } from './standard-bom-registration-order';

const at = (iso: string) => new Date(iso);

describe('StandardBomRegistrationOrder — which standard BOM of an MI is current', () => {
  it('has no current standard BOM for an MI with none', () => {
    expect(StandardBomRegistrationOrder.currentOf([])).toBeNull();
  });

  it('is the most recently registered one still in existence', () => {
    expect(
      StandardBomRegistrationOrder.currentOf([
        {
          standardBomId: 'a',
          registeredAt: at('2026-01-01T08:00:00Z'),
          sequence: 1,
        },
        {
          standardBomId: 'c',
          registeredAt: at('2026-01-03T08:00:00Z'),
          sequence: 3,
        },
        {
          standardBomId: 'b',
          registeredAt: at('2026-01-02T08:00:00Z'),
          sequence: 2,
        },
      ]),
    ).toBe('c');
  });

  // Review focus 1: two standard BOMs registered in the same instant (a
  // pinned clock, or one transaction's timestamp) — still one current.
  it('breaks a tie on the registration instant by the registration sequence', () => {
    expect(
      StandardBomRegistrationOrder.currentOf([
        {
          standardBomId: 'later',
          registeredAt: at('2026-01-01T08:00:00Z'),
          sequence: 8,
        },
        {
          standardBomId: 'earlier',
          registeredAt: at('2026-01-01T08:00:00Z'),
          sequence: 7,
        },
      ]),
    ).toBe('later');
  });

  it('goes by the instant before the sequence', () => {
    expect(
      StandardBomRegistrationOrder.currentOf([
        {
          standardBomId: 'newer',
          registeredAt: at('2026-01-02T08:00:00Z'),
          sequence: 1,
        },
        {
          standardBomId: 'older',
          registeredAt: at('2026-01-01T08:00:00Z'),
          sequence: 9,
        },
      ]),
    ).toBe('newer');
  });

  it('lists them newest first', () => {
    expect(
      StandardBomRegistrationOrder.newestFirst([
        {
          standardBomId: 'a',
          registeredAt: at('2026-01-01T08:00:00Z'),
          sequence: 1,
        },
        {
          standardBomId: 'c',
          registeredAt: at('2026-01-02T08:00:00Z'),
          sequence: 2,
        },
        {
          standardBomId: 'b',
          registeredAt: at('2026-01-01T08:00:00Z'),
          sequence: 3,
        },
      ]).map((registration) => registration.standardBomId),
    ).toEqual(['c', 'b', 'a']);
  });
});
