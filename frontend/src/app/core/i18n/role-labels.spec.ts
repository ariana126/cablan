import { describe, expect, it } from 'vitest';

import { Role } from '../../api/model';
import { ROLE_LABELS } from './role-labels';

describe('ROLE_LABELS', () => {
  it('names the two maintenance roles in Persian', () => {
    expect(ROLE_LABELS[Role.technical_manager]).toBe('مدیر فنی');
    expect(ROLE_LABELS[Role.pm_inspector]).toBe('بازرس PM');
  });

  it('names the inspection manager and the line inspector in Persian', () => {
    expect(ROLE_LABELS[Role.management]).toBe('مدیر بازرسی');
    expect(ROLE_LABELS[Role.qc_inspector]).toBe('بازرس خط');
  });

  // Issue #130.
  it('names the factory manager in Persian', () => {
    expect(ROLE_LABELS[Role.factory_manager]).toBe('مدیر کارخانه');
  });

  // Finance area 0 (ADR 0012).
  it('names the two sales roles in Persian', () => {
    expect(ROLE_LABELS[Role.sales_accountant]).toBe('حسابدار فروش');
    expect(ROLE_LABELS[Role.sales_manager]).toBe('مدیر فروش');
  });

  it('names the treasurer in Persian', () => {
    expect(ROLE_LABELS[Role.treasurer]).toBe('خزانه‌دار');
  });

  it('labels every role the API knows about', () => {
    for (const role of Object.values(Role)) {
      expect(ROLE_LABELS[role]).toBeTruthy();
    }
  });
});
