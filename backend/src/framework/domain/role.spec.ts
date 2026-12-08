import {
  FINANCE_ROLES,
  PRODUCTION_OVERSIGHT_ROLES,
  PRODUCTION_ROLES,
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
