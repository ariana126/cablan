import { Role } from '../../api/model';

/** The Persian label shown for each role the API knows about. */
export const ROLE_LABELS: Readonly<Record<Role, string>> = {
  [Role.system_admin]: 'مدیر سیستم',
  [Role.management]: 'مدیریت',
  [Role.qc_inspector]: 'بازرس کنترل کیفیت',
  [Role.reporter]: 'گزارشگیر',
  [Role.technical_manager]: 'مدیر فنی',
  [Role.pm_inspector]: 'بازرس PM',
  [Role.factory_manager]: 'مدیر کارخانه',
  // Finance area 0 (ADR 0012): they reach nothing outside «مالی».
  [Role.sales_accountant]: 'حسابدار فروش',
  [Role.sales_manager]: 'مدیر فروش',
  [Role.treasurer]: 'خزانه‌دار',
};
