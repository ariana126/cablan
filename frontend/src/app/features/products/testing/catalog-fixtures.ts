import { AppManufacturingInstruction } from '../../../core/manufacturing-instructions/manufacturing-instructions-gateway';
import { AppProductFolder } from '../../../core/products/product-folders-gateway';
import { AppProduct } from '../../../core/products/products-gateway';
import { aProduct } from '../../../core/products/testing/classification-fixtures';

const folder = (
  id: string,
  parentId: string | null,
  name: string,
  code: string,
): AppProductFolder => ({ id, parentId, name, code, fullName: name, fullCode: code });

/** «شبکه › UTP › مس», «شبکه › FTP › مس» and «کواکسیال › مس». */
export const FOLDERS: AppProductFolder[] = [
  folder('net', null, 'شبکه', '01'),
  folder('utp', 'net', 'UTP', '01'),
  folder('utp-cu', 'utp', 'مس', '01'),
  folder('ftp', 'net', 'FTP', '02'),
  folder('ftp-cu', 'ftp', 'مس', '01'),
  folder('coax', null, 'کواکسیال', '02'),
  folder('coax-cu', 'coax', 'مس', '01'),
];

const structure = (valueName: string) => ({
  attributeId: 'structure',
  attributeName: 'ساختار کابل',
  valueId: valueName.toLowerCase(),
  valueName,
});
const COPPER = {
  attributeId: 'conductor',
  attributeName: 'جنس هادی',
  valueId: 'cu',
  valueName: 'مس',
};

export const UTP: AppProduct = aProduct({
  id: 'utp-1',
  name: '',
  naming: 'automatic',
  code: '01',
  folderId: 'utp-cu',
  fullName: 'شبکه UTP مس',
  fullCode: '01/01/01/01',
  familyId: 'net',
  familyName: 'شبکه',
  attributes: [structure('UTP'), COPPER],
});

export const FTP: AppProduct = aProduct({
  ...UTP,
  id: 'ftp-1',
  folderId: 'ftp-cu',
  fullName: 'شبکه FTP مس',
  fullCode: '01/02/01/01',
  attributes: [structure('FTP'), COPPER],
});

export const COAX: AppProduct = aProduct({
  ...UTP,
  id: 'coax-1',
  folderId: 'coax-cu',
  fullName: 'کواکسیال مس',
  fullCode: '02/01/01',
  familyId: 'coax',
  familyName: 'کواکسیال',
  attributes: [COPPER],
});

export const NYY: AppProduct = aProduct({
  id: 'nyy',
  name: 'کابل NYY',
  fullName: 'کابل NYY',
  fullCode: 'TMP-1',
  code: 'TMP-1',
});

export const PRODUCTS: AppProduct[] = [UTP, FTP, COAX, NYY];

export const anMi = (
  overrides: Partial<AppManufacturingInstruction> = {},
): AppManufacturingInstruction => ({
  id: 'mi-1',
  miCode: 'MI-100',
  standardLength: 1000,
  productId: 'utp-1',
  productName: UTP.fullName,
  productCode: UTP.fullCode,
  components: [
    {
      id: 'core',
      name: 'مغزی',
      materials: [
        { id: 'copper', name: 'مسی' },
        { id: 'tin', name: 'قلع' },
      ],
    },
    { id: 'sheath', name: 'روکش', materials: [{ id: 'pvc', name: 'PVC' }] },
  ],
  standardBomCount: 1,
  currentStandardBomId: 'bom-1',
  ...overrides,
});
