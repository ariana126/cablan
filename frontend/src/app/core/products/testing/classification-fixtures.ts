import { AppProductAttribute } from '../product-attributes-gateway';
import { AppAllowedValue, AppProductFamily } from '../product-families-gateway';
import { AppProduct } from '../products-gateway';

/** A product as the gateway answers it; unclassified at the root unless told. */
export function aProduct(overrides: Partial<AppProduct> = {}): AppProduct {
  return {
    id: 'product-1',
    name: 'کابل NYY *',
    naming: 'manual',
    code: 'TMP-1',
    folderId: null,
    fullName: 'کابل NYY *',
    fullCode: 'TMP-1',
    familyId: null,
    familyName: null,
    attributes: [],
    ...overrides,
  };
}

const value = (valueId: string, name: string, showInName = true): AppAllowedValue => ({
  valueId,
  name,
  showInName,
});

/** The approved background's attributes, «نوع بسته بندی» being in no family. */
export const ATTRIBUTES: AppProductAttribute[] = [
  {
    id: 'conductor',
    name: 'جنس هادی',
    values: [
      { id: 'cu', name: 'مس' },
      { id: 'cca', name: 'CCA' },
    ],
  },
  {
    id: 'section',
    name: 'مقطع هادی',
    values: [
      { id: 's45', name: '0.45' },
      { id: 's52', name: '0.52' },
      { id: 's60', name: '0.60' },
    ],
  },
  {
    id: 'type',
    name: 'نوع کابل',
    values: [
      { id: 'simple', name: 'ساده' },
      { id: 'combined', name: 'ترکیبی' },
    ],
  },
  { id: 'brand', name: 'مارک', values: [{ id: 'legrand', name: 'Legrand' }] },
  {
    id: 'packing',
    name: 'نوع بسته بندی',
    values: [
      { id: 'coil', name: 'حلقه' },
      { id: 'reel', name: 'قرقره' },
    ],
  },
];

/** «کابل شبکه»: «مقطع هادی» has a list per branch of «جنس هادی», «ساده» stays out of the name. */
export const NETWORK: AppProductFamily = {
  id: 'network',
  name: 'کابل شبکه',
  productCount: 1,
  attributes: [
    { id: 'conductor', name: 'جنس هادی' },
    { id: 'section', name: 'مقطع هادی' },
    { id: 'type', name: 'نوع کابل' },
    { id: 'brand', name: 'مارک' },
  ],
  nameOrder: ['type', 'conductor', 'section', 'brand'],
  allowedValues: [
    { attributeId: 'conductor', branch: null, values: [value('cu', 'مس'), value('cca', 'CCA')] },
    {
      attributeId: 'section',
      branch: ['cu'],
      values: [value('s45', '0.45'), value('s52', '0.52')],
    },
    {
      attributeId: 'section',
      branch: ['cca'],
      values: [value('s52', '0.52'), value('s60', '0.60')],
    },
    {
      attributeId: 'type',
      branch: null,
      values: [value('simple', 'ساده', false), value('combined', 'ترکیبی')],
    },
    { attributeId: 'brand', branch: null, values: [value('legrand', 'Legrand')] },
  ],
};

/** «کابل شبکه مس 0.52 Legrand», filed under its family and values. */
export const NETWORK_PRODUCT: AppProduct = aProduct({
  id: 'network-1',
  name: '',
  naming: 'automatic',
  code: '01',
  folderId: 'f-legrand',
  fullName: 'کابل شبکه مس 0.52 Legrand',
  fullCode: '01/01/01/01/01/01',
  familyId: 'network',
  familyName: 'کابل شبکه',
  attributes: [
    { attributeId: 'conductor', attributeName: 'جنس هادی', valueId: 'cu', valueName: 'مس' },
    { attributeId: 'section', attributeName: 'مقطع هادی', valueId: 's52', valueName: '0.52' },
    { attributeId: 'type', attributeName: 'نوع کابل', valueId: 'simple', valueName: 'ساده' },
    { attributeId: 'brand', attributeName: 'مارک', valueId: 'legrand', valueName: 'Legrand' },
  ],
});
