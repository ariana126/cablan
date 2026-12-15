import { AppComponent as AppComponentRecord } from '../../../core/components/components-gateway';
import { AppManufacturingInstruction } from '../../../core/manufacturing-instructions/manufacturing-instructions-gateway';
import { AppMaterial } from '../../../core/materials/materials-gateway';
import { AppProduct } from '../../../core/products/products-gateway';

/** «کابل NYY» (02/7), filed in folder f1. */
export const PRODUCT: AppProduct = {
  id: 'p1',
  name: 'NYY',
  naming: 'manual',
  code: '7',
  folderId: 'f1',
  fullName: 'کابل NYY',
  fullCode: '02/7',
  familyId: null,
  familyName: null,
  attributes: [],
};

export const OTHER_PRODUCT: AppProduct = {
  id: 'p2',
  name: 'UTP',
  naming: 'manual',
  code: '8',
  folderId: 'f1',
  fullName: 'کابل UTP',
  fullCode: '02/8',
  familyId: null,
  familyName: null,
  attributes: [],
};

export const COMPONENTS: AppComponentRecord[] = [
  { id: 'core', name: 'مغزی' },
  { id: 'sheath', name: 'روکش' },
  { id: 'armour', name: 'زره' },
];

export const MATERIALS: AppMaterial[] = [
  { id: 'copper', name: 'مسی', code: 'M-1' },
  { id: 'tin', name: 'قلع', code: 'M-2' },
  { id: 'pvc', name: 'PVC', code: 'M-3' },
];

/** MI-100 of «کابل NYY»: «مغزی» (مسی) then «روکش» (PVC), one standard BOM. */
export const MI: AppManufacturingInstruction = {
  id: 'mi-1',
  miCode: 'MI-100',
  standardLength: 500,
  productId: 'p1',
  productName: 'کابل NYY',
  productCode: '02/7',
  components: [
    { id: 'core', name: 'مغزی', materials: [{ id: 'copper', name: 'مسی' }] },
    { id: 'sheath', name: 'روکش', materials: [{ id: 'pvc', name: 'PVC' }] },
  ],
  standardBomCount: 1,
  currentStandardBomId: 'sb-1',
};

/** `mi` as the API reads it (`GET /manufacturing-instructions`). */
export function miReadModel(mi: AppManufacturingInstruction = MI) {
  return {
    id: mi.id,
    miCode: mi.miCode,
    standardLength: mi.standardLength,
    productId: mi.productId,
    productName: mi.productName,
    productCode: mi.productCode,
    components: mi.components.map((component) => ({
      componentId: component.id,
      name: component.name,
      materials: component.materials.map((material) => ({
        materialId: material.id,
        name: material.name,
      })),
    })),
    standardBomCount: mi.standardBomCount,
    currentStandardBomId: mi.currentStandardBomId,
    createdAt: '2026-12-01T08:00:00.000Z',
    updatedAt: '2026-12-01T08:00:00.000Z',
  };
}
