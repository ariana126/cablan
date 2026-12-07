import { StandardBomExportItem } from '@manufacturing-instructions/application/queries/export-standard-boms/standard-bom-export.read-model';

import {
  buildStandardBomExportGrid,
  StandardBomExportFormat,
} from './standard-bom-export-grid';

/**
 * Two standard BOMs of two MIs: the first active but no longer its MI's current, with three
 * (component, material) entries; the second its MI's current but inactive — «جاری» and «فعال»
 * are two different things (ADR 0011) — with one and no description. The expected grids are written out by hand.
 */
const mi1001: StandardBomExportItem = {
  miCode: '1001',
  productName: 'کابل شبکه U/UTP 0.42 LEGRAND',
  standardLength: 305,
  active: true,
  isCurrent: false,
  description: 'بررسی کیفیت اولیه',
  components: [
    {
      name: 'مغزی',
      materials: [
        { name: 'مسی', weight: 10 },
        { name: 'آلومینیوم', weight: 5 },
      ],
    },
    { name: 'روکش', materials: [{ name: 'مسی', weight: 8 }] },
  ],
};

const mi1002: StandardBomExportItem = {
  miCode: '1002',
  productName: 'کابل شبکه U/UTP 0.42 LEGRAND',
  standardLength: 500,
  active: false,
  isCurrent: true,
  description: null,
  components: [
    { name: 'روکش', materials: [{ name: 'آلومینیوم', weight: 12 }] },
  ],
};

const LEADING_HEADERS = [
  'کد MI',
  'نام محصول',
  'متراژ استاندارد',
  'جاری',
  'فعال',
  'توضیحات',
];

const MI_1001_LEADING = [
  '1001',
  'کابل شبکه U/UTP 0.42 LEGRAND',
  305,
  'خیر',
  'بله',
  'بررسی کیفیت اولیه',
];

const MI_1002_LEADING = [
  '1002',
  'کابل شبکه U/UTP 0.42 LEGRAND',
  500,
  'بله',
  'خیر',
  '-',
];

describe('buildStandardBomExportGrid', () => {
  it('shapes one row per (component, material) entry in the "perMaterial" format', () => {
    const grid = buildStandardBomExportGrid(
      [mi1001, mi1002],
      StandardBomExportFormat.PerMaterial,
    );

    expect(grid).toEqual([
      [...LEADING_HEADERS, 'نام جز', 'نام مواد اولیه', 'وزن مواد اولیه'],
      [...MI_1001_LEADING, 'مغزی', 'مسی', 10],
      [...MI_1001_LEADING, 'مغزی', 'آلومینیوم', 5],
      [...MI_1001_LEADING, 'روکش', 'مسی', 8],
      [...MI_1002_LEADING, 'روکش', 'آلومینیوم', 12],
    ]);
  });

  it('gives each material line a numbered (component, material, weight) slot in the "perBom" format, padding missing slots with -', () => {
    const grid = buildStandardBomExportGrid(
      [mi1001, mi1002],
      StandardBomExportFormat.PerBom,
    );

    expect(grid).toEqual([
      [
        ...LEADING_HEADERS,
        'جز ۱',
        'مواد اولیه ۱',
        'وزن ۱',
        'جز ۲',
        'مواد اولیه ۲',
        'وزن ۲',
        'جز ۳',
        'مواد اولیه ۳',
        'وزن ۳',
      ],
      [
        ...MI_1001_LEADING,
        'مغزی',
        'مسی',
        10,
        'مغزی',
        'آلومینیوم',
        5,
        'روکش',
        'مسی',
        8,
      ],
      [
        ...MI_1002_LEADING,
        'روکش',
        'آلومینیوم',
        12,
        '-',
        '-',
        '-',
        '-',
        '-',
        '-',
      ],
    ]);
  });

  it('produces only a header row when there is nothing to export', () => {
    expect(
      buildStandardBomExportGrid([], StandardBomExportFormat.PerMaterial),
    ).toEqual([
      [...LEADING_HEADERS, 'نام جز', 'نام مواد اولیه', 'وزن مواد اولیه'],
    ]);
    expect(
      buildStandardBomExportGrid([], StandardBomExportFormat.PerBom),
    ).toEqual([LEADING_HEADERS]);
  });
});
