import {
  FINANCE_ROLES,
  PRODUCTION_OVERSIGHT_ROLES,
  PRODUCTION_ROLES,
  RECEIPT_TRIAGE_ROLES,
  Role,
} from './role';

describe('Role', () => {
  it('knows the two sales roles finance is for, by the names stored and sent', () => {
    expect(Object.values(Role)).toEqual(
      expect.arrayContaining(['sales_accountant', 'sales_manager']),
    );
  });

  it('keeps the sales roles out of every production section', () => {
    const salesRoles = Object.values(Role).filter((role) =>
      role.startsWith('sales_'),
    );

    expect(salesRoles).toHaveLength(2);
    expect(
      [...PRODUCTION_ROLES, ...PRODUCTION_OVERSIGHT_ROLES].filter((role) =>
        salesRoles.includes(role),
      ),
    ).toEqual([]);
  });

  it('knows the treasurer, by the name stored and sent, and keeps them out of the sales side of finance and every production section', () => {
    expect(Role.Treasurer).toBe('treasurer');
    expect(
      [
        ...PRODUCTION_ROLES,
        ...PRODUCTION_OVERSIGHT_ROLES,
        ...FINANCE_ROLES,
      ].filter((role) => role === Role.Treasurer),
    ).toEqual([]);
  });
});

describe('FINANCE_ROLES', () => {
  it('are the system admin and the two sales roles', () => {
    expect(FINANCE_ROLES).toEqual([
      Role.SystemAdmin,
      Role.SalesAccountant,
      Role.SalesManager,
    ]);
  });
});

describe('RECEIPT_TRIAGE_ROLES', () => {
  it('is the system admin and the treasurer', () => {
    expect(RECEIPT_TRIAGE_ROLES).toEqual([Role.SystemAdmin, Role.Treasurer]);
  });
});
