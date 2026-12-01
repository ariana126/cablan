// One change an edit made to a daily BOM, as it is described to a person —
// one Persian line each, `changeLineOf()`. The same lines make up a
// correction's edit details («جزئیات ویرایش») and a review edit's block of
// the management note («توضیحات مدیریت»).

// The scalar fields an edit can change. The one list: `EditedField` is
// derived from it. The sample length's line (issue #143) comes first, before
// the material lines whose weights it rescales; the rest follow every
// material line, in this order.
export const EDITED_FIELDS = [
  'sampleLength',
  'orderNumber',
  // Issue #101: the daily BOM re-pointed at another standard BOM of the
  // same product on its order.
  'standardBomMiCode',
  'trackingNumber',
  'description',
] as const;

export type EditedField = (typeof EDITED_FIELDS)[number];

export function isEditedField(field: string): field is EditedField {
  return (EDITED_FIELDS as readonly string[]).includes(field);
}

const FIELD_LABELS: Record<EditedField, string> = {
  sampleLength: 'طول نمونه',
  orderNumber: 'شماره سفارش',
  standardBomMiCode: 'کد MI',
  trackingNumber: 'شماره ردیابی',
  description: 'توضیحات',
};

// A scalar field's move; `''` stands for "no value" (an absent description).
export interface FieldEditChange {
  readonly kind: 'field';
  readonly field: EditedField;
  readonly previousValue: string;
  readonly newValue: string;
}

// A line's weight as a change reads it: grams, or `UNMEASURED` for a line
// never weighed (issue #136).
export const UNMEASURED = 'unmeasured';
export type LineWeight = number | typeof UNMEASURED;

// A material line's weight move, keyed by its (component, material) pair.
// `null` on one side means the line did not exist there — it was added
// (`previousWeight: null`) or removed (`newWeight: null`).
export interface MaterialEditChange {
  readonly kind: 'material';
  readonly componentId: string;
  readonly componentName: string;
  readonly materialId: string;
  readonly materialName: string;
  readonly previousWeight: LineWeight | null;
  readonly newWeight: LineWeight | null;
}

export type BomEditChange = FieldEditChange | MaterialEditChange;

/**
 * The change as one Persian line. Weights in their canonical number form
 * (`3`, not `3.0`); an empty value — an unmeasured weight too — reads `-`.
 */
export function changeLineOf(change: BomEditChange): string {
  if (change.kind === 'field') {
    return `${FIELD_LABELS[change.field]} از ${change.previousValue || '-'} به ${change.newValue || '-'} تغییر کرد`;
  }
  const { componentName, materialName, previousWeight, newWeight } = change;
  if (previousWeight === null) {
    return `مواد اولیه ${materialName} با وزن ${weightText(newWeight)} به جز ${componentName} اضافه شد`;
  }
  if (newWeight === null) {
    return `مواد اولیه ${materialName} با وزن ${weightText(previousWeight)} از جز ${componentName} حذف شد`;
  }
  return `وزن جز ${componentName} مواد اولیه ${materialName} از ${weightText(previousWeight)} به ${weightText(newWeight)} تغییر کرد`;
}

function weightText(weight: LineWeight | null): string {
  return weight === null || weight === UNMEASURED ? '-' : String(weight);
}
