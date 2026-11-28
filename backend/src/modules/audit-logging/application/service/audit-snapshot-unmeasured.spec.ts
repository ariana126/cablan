import { AuditSnapshot, materialWeightChanges } from './audit-snapshot';

// Issue #136: a daily-BOM line the System Admin's correction of its product
// added is unmeasured — its weight `null`.
describe('an unmeasured daily-BOM line in the audit trail', () => {
  it('reads as not recorded in a composition line', () => {
    const lines = AuditSnapshot.of({}, [
      {
        name: 'مغزی',
        materials: [
          { name: 'مسی', weightInGrams: 3 },
          { name: 'قلع', weightInGrams: null },
        ],
      },
    ]).asDeletion();

    expect(lines).toEqual([
      {
        field: 'component',
        previousValue: 'مغزی: مسی (3 گرم)، قلع (ثبت نشده)',
        newValue: '',
      },
    ]);
  });

  it('reads as no weight before it is weighed', () => {
    const changes = materialWeightChanges(
      [{ name: 'مغزی', materials: [{ name: 'قلع', weightInGrams: null }] }],
      [{ name: 'مغزی', materials: [{ name: 'قلع', weightInGrams: 20 }] }],
    );

    expect(changes).toEqual([
      { field: 'materialWeight:مغزی:قلع', previousValue: '', newValue: '20' },
    ]);
  });
});
