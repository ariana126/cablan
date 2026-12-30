import { describe, expect, it } from 'vitest';

import { RECORD_TYPE_LABELS } from './record-type-labels';

describe('RECORD_TYPE_LABELS', () => {
  it.each([
    ['User', 'کاربر'],
    ['Product', 'محصول'],
    ['Component', 'جز'],
    ['Material', 'مواد اولیه'],
    // The MI, the recipe of one product variation.
    ['ManufacturingInstruction', 'روش تولید (MI)'],
    ['StandardBom', 'آنالیز استاندارد'],
    ['Bom', 'آنالیز روزانه'],
    ['Order', 'سفارش'],
    ['MaterialImport', 'بارگذاری گروهی'],
    ['Equipment', 'تجهیز'],
    ['MaintenanceActivity', 'فعالیت تعمیرات و نگهداری'],
    ['PmPlanItem', 'برنامه PM'],
    ['MaintenanceExecution', 'انجام PM'],
    ['QcActivity', 'فعالیت QC'],
    ['QcExecution', 'انجام QC'],
    // The product tree's folders.
    ['ProductFolder', 'پوشه محصولات'],
    ['ProductFamily', 'خانواده محصول'],
    ['ProductAttribute', 'ویژگی محصول'],
    ['TemporaryProductRegistration', 'ثبت محصول موقت'],
    // Finance area 1.
    ['Proforma', 'پیش‌فاکتور'],
    // Finance area 4.
    ['CustomerAccount', 'حساب مشتری'],
    // Finance area 3b.
    ['SalesInvoice', 'فاکتور فروش'],
    ['ShiftProgram', 'برنامه شیفت'],
  ] as const)("names the '%s' record type in Persian", (recordType, label) => {
    expect(RECORD_TYPE_LABELS[recordType]).toBe(label);
  });
});
