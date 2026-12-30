import { AppRecordType } from '../../core/audit-log/audit-log-gateway';

/** The Persian label shown for each record type the audit log knows about. */
export const RECORD_TYPE_LABELS: Readonly<Record<AppRecordType, string>> = {
  User: 'کاربر',
  Product: 'محصول',
  Component: 'جز',
  Material: 'مواد اولیه',
  ManufacturingInstruction: 'روش تولید (MI)',
  StandardBom: 'آنالیز استاندارد',
  Bom: 'آنالیز روزانه',
  Order: 'سفارش',
  MaterialImport: 'بارگذاری گروهی',
  Equipment: 'تجهیز',
  MaintenanceActivity: 'فعالیت تعمیرات و نگهداری',
  PmPlanItem: 'برنامه PM',
  MaintenanceExecution: 'انجام PM',
  QcActivity: 'فعالیت QC',
  QcExecution: 'انجام QC',
  ProductFolder: 'پوشه محصولات',
  ProductFamily: 'خانواده محصول',
  ProductAttribute: 'ویژگی محصول',
  TemporaryProductRegistration: 'ثبت محصول موقت',
  Proforma: 'پیش‌فاکتور',
  // Finance area 4.
  CustomerAccount: 'حساب مشتری',
  SalesInvoice: 'فاکتور فروش',
  ShiftProgram: 'برنامه شیفت',
};
