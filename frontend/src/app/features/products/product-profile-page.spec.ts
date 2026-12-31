import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ApplicationRef } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MatDialog, MatDialogRef } from '@angular/material/dialog';
import { provideRouter, Router } from '@angular/router';
import { of } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { Role } from '../../api/model';
import { signInAs } from '../../core/identity/testing/sign-in-as';
import { AppManufacturingInstruction } from '../../core/manufacturing-instructions/manufacturing-instructions-gateway';
import { AppProduct } from '../../core/products/products-gateway';
import { aProduct } from '../../core/products/testing/classification-fixtures';
import { AppStandardBom } from '../../core/standard-boms/standard-boms-gateway';
import { OfferDialog } from '../../ui/offer-dialog/offer-dialog';
import { ConfirmDeleteMiDialog } from '../manufacturing-instructions/confirm-delete-mi-dialog';
import { MiFormDialog } from '../manufacturing-instructions/mi-form-dialog';
import { miReadModel } from '../manufacturing-instructions/testing/mi-fixtures';
import { ConfirmDeleteStandardBomDialog } from '../standard-boms/confirm-delete-standard-bom-dialog';
import { StandardBomFormDialog } from '../standard-boms/standard-bom-form-dialog';
import { ConfirmDeleteProductDialog } from './confirm-delete-product-dialog';
import { ProductFormDialog } from './product-form-dialog';
import { ProductListStore } from './product-list-store';
import { ProductProfilePage } from './product-profile-page';
import { anMi, FOLDERS, NYY, PRODUCTS, UTP } from './testing/catalog-fixtures';

const SECOND_MI = anMi({ id: 'mi-2', miCode: 'MI-200', standardBomCount: 1 });
const MIS = [SECOND_MI, anMi({ standardBomCount: 2 })];

const aBom = (overrides: Partial<AppStandardBom> = {}): AppStandardBom => ({
  id: 'bom-1',
  manufacturingInstructionId: 'mi-1',
  miCode: 'MI-100',
  standardLength: 1000,
  active: false,
  description: 'پس از بازنگری',
  productId: 'utp-1',
  productName: UTP.fullName,
  registeredAt: '2026-12-02T08:00:00.000Z',
  isCurrent: true,
  components: [
    {
      id: 'core',
      name: 'مغزی',
      materials: [
        { id: 'copper', name: 'مسی', weight: 120 },
        { id: 'tin', name: 'قلع', weight: 3.5 },
      ],
    },
  ],
  ...overrides,
});
const OLD_BOM = aBom({
  id: 'bom-0',
  active: true,
  isCurrent: false,
  registeredAt: '2026-12-01T08:00:00.000Z',
});
const OTHER_BOM = aBom({
  id: 'bom-2',
  manufacturingInstructionId: 'mi-2',
  miCode: 'MI-200',
  active: true,
});
const BOMS = [aBom(), OLD_BOM, OTHER_BOM];

interface Answers {
  id?: string;
  products?: readonly AppProduct[];
  mis?: readonly AppManufacturingInstruction[] | 'fails';
  boms?: readonly AppStandardBom[] | 'fails';
}

const http = (): HttpTestingController => TestBed.inject(HttpTestingController);
const tick = (): void => TestBed.inject(ApplicationRef).tick();
const FAILED = { status: 500, statusText: 'Server Error' } as const;

function answer({ id = 'utp-1', products = PRODUCTS, mis = MIS, boms = BOMS }: Answers = {}): void {
  tick();
  http().expectOne({ method: 'GET', url: '/api/products' }).flush(products);
  http().expectOne({ method: 'GET', url: '/api/product-folders' }).flush(FOLDERS);
  const read = http().expectOne(`/api/manufacturing-instructions?productId=${id}`);
  if (mis === 'fails') {
    read.flush(null, FAILED);
    return;
  }
  read.flush({ items: mis.map(miReadModel), total: mis.length });
  for (const mi of mis) {
    const bomRead = http().match(`/api/standard-boms?manufacturingInstructionId=${mi.id}`)[0];
    if (boms === 'fails') {
      if (!bomRead.cancelled) {
        bomRead.flush(null, FAILED);
      }
    } else {
      bomRead.flush(boms.filter((bom) => bom.manufacturingInstructionId === mi.id));
    }
  }
}

async function openPage(answers: Answers = {}, role: Role = Role.management) {
  await signInAs(role, http());
  const fixture = TestBed.createComponent(ProductProfilePage);
  fixture.componentRef.setInput('id', answers.id ?? 'utp-1');
  document.body.append(fixture.nativeElement);
  tick();
  for (const url of ['/api/components', '/api/materials']) {
    http().expectOne({ method: 'GET', url }).flush([]);
  }
  answer(answers);
  await fixture.whenStable();
  return { fixture, root: fixture.nativeElement as HTMLElement };
}

const text = (element: Element | null | undefined): string =>
  (element?.textContent ?? '').replace(/\s+/g, ' ').trim();
const all = <E extends HTMLElement>(root: ParentNode, selector: string): E[] =>
  Array.from(root.querySelectorAll<E>(selector));
const button = (root: ParentNode, label: string): HTMLButtonElement | undefined =>
  all<HTMLButtonElement>(root, 'button').find((candidate) => text(candidate) === label);
const headers = (root: HTMLElement): HTMLElement[] => all(root, 'mat-expansion-panel-header');

async function openTab(fixture: ComponentFixture<unknown>, label: string): Promise<HTMLElement> {
  const root = fixture.nativeElement as HTMLElement;
  all(root, '[role="tab"]')
    .find((tab) => text(tab).startsWith(label))!
    .click();
  await fixture.whenStable();
  return root;
}

async function openPanel(fixture: ComponentFixture<unknown>, index = 0): Promise<HTMLElement> {
  const root = fixture.nativeElement as HTMLElement;
  headers(root)[index].click();
  await fixture.whenStable();
  return all(root, 'mat-expansion-panel')[index];
}

const rowsOf = (root: ParentNode, label: string): string[][] =>
  all(root, `table[aria-label="${label}"] tbody tr`).map((row) => all(row, 'td').map(text));

function answerDialogs(answers: Map<unknown, unknown>) {
  return vi
    .spyOn(TestBed.inject(MatDialog), 'open')
    .mockImplementation(
      (component: unknown) =>
        ({ afterClosed: () => of(answers.get(component)) }) as MatDialogRef<unknown, unknown>,
    );
}

describe('ProductProfilePage', () => {
  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([{ path: '**', children: [] }]),
      ],
    });
  });

  afterEach(() => {
    http().verify();
    document.body.replaceChildren();
  });

  describe('the head', () => {
    it('names the product, its code under it, and leads back to the list', async () => {
      const { root } = await openPage();

      expect(text(root.querySelector('h1'))).toBe(UTP.fullName);
      expect(root.querySelector('app-product-code')?.textContent?.trim()).toBe('01/01/01/01');
      const back = all<HTMLAnchorElement>(root, 'a').find(
        (link) => text(link) === 'بازگشت به فهرست محصولات',
      );
      expect(back?.getAttribute('href')).toBe('/products');
    });

    it('counts the MIs and standard BOMs on their tabs', async () => {
      const { root } = await openPage();

      expect(all(root, '[role="tab"]').map(text)).toEqual([
        'مشخصات محصول',
        'روش‌های تولید (MI) ۲',
        'آنالیزهای استاندارد ۳',
      ]);
    });

    it('says so when there is no such product', async () => {
      const { root } = await openPage({ id: 'gone', mis: [] });

      expect(root.textContent).toContain('این محصول پیدا نشد.');
      expect(all(root, 'a').map(text)).toContain('بازگشت به فهرست محصولات');
      expect(button(root, 'ویرایش')).toBeUndefined();
    });

    it('offers a retry when the product could not be read', async () => {
      await signInAs(Role.reporter, http());
      const fixture = TestBed.createComponent(ProductProfilePage);
      fixture.componentRef.setInput('id', 'utp-1');
      const root = fixture.nativeElement as HTMLElement;
      tick();
      http().expectOne('/api/products').flush(null, FAILED);
      http().expectOne('/api/product-folders').flush(FOLDERS);
      http().expectOne('/api/manufacturing-instructions?productId=utp-1').flush({ items: [] });
      await fixture.whenStable();
      expect(root.textContent).not.toContain('پیدا نشد');

      button(root, 'تلاش دوباره')!.click();
      answer({ mis: [] });
      await fixture.whenStable();
      expect(text(root.querySelector('h1'))).toBe(UTP.fullName);
      // Nobody who can't write products is offered to.
      expect(button(root, 'ویرایش')).toBeUndefined();
    });

    it('tells a visitor the API refuses so', async () => {
      await signInAs(Role.reporter, http());
      const fixture = TestBed.createComponent(ProductProfilePage);
      fixture.componentRef.setInput('id', 'utp-1');
      tick();
      for (const url of [
        '/api/products',
        '/api/product-folders',
        '/api/manufacturing-instructions?productId=utp-1',
      ]) {
        http().expectOne(url).flush(null, { status: 403, statusText: 'Forbidden' });
      }
      await fixture.whenStable();

      expect(text((fixture.nativeElement as HTMLElement).querySelector('[role="alert"]'))).toBe(
        'شما دسترسی لازم برای مشاهده این بخش را ندارید.',
      );
    });
  });

  describe('مشخصات محصول', () => {
    const facts = (root: HTMLElement): Record<string, string> =>
      Object.fromEntries(
        all(root, 'dl dt').map((term) => [text(term), text(term.nextElementSibling)]),
      );

    it('gives every fact, the code last', async () => {
      const { root } = await openPage();

      expect(facts(root)).toEqual({
        'نام کامل': 'شبکه UTP مس',
        'کد کامل': '01/01/01/01',
        'نحوه نام‌گذاری': 'خودکار',
        'خانواده محصول': 'شبکه',
        'ساختار کابل': 'UTP',
        'جنس هادی': 'مس',
        'مسیر در درخت': 'شبکه › UTP › مس',
        کد: '01',
      });
      expect(text(all(root, 'dl dt').at(-1))).toBe('کد');
    });

    it('says an unclassified product is so, at the root', async () => {
      const { root } = await openPage({ id: NYY.id, mis: [] });

      expect(facts(root)).toMatchObject({
        'خانواده محصول': 'طبقه‌بندی‌نشده',
        'مسیر در درخت': 'ریشه',
        'نحوه نام‌گذاری': 'دستی',
      });
    });
  });

  describe('روش‌های تولید (MI)', () => {
    it('opens each MI in place: its length, composition in order, and standard BOMs', async () => {
      const { fixture, root } = await openPage();
      await openTab(fixture, 'روش‌های تولید (MI)');

      expect(headers(root).map(text)).toEqual([
        'MI-100 متراژ استاندارد: ۱٬۰۰۰ متر ۲ آنالیز استاندارد',
        'MI-200 متراژ استاندارد: ۱٬۰۰۰ متر ۱ آنالیز استاندارد',
      ]);

      const panel = await openPanel(fixture);

      expect(rowsOf(panel, 'اجزای روش تولید MI-100')).toEqual([
        ['مغزی', 'مسی، قلع'],
        ['روکش', 'PVC'],
      ]);
      const boms = rowsOf(panel, 'آنالیزهای استاندارد MI-100');
      expect(boms.map(([, current, active]) => [current, active])).toEqual([
        ['-', 'فعال'],
        ['جاری', 'غیرفعال'],
      ]);
    });

    // A registration time titles each standard BOM's card, so `styles/_stacked-table.scss` shows
    // its column name beside it; a component's name titles the composition's and needs none.
    it('labels the standard BOMs’ card titles on a phone, not the composition’s', async () => {
      const { fixture } = await openPage();
      await openTab(fixture, 'روش‌های تولید (MI)');
      const panel = await openPanel(fixture);

      const named = (name: string) => panel.querySelector(`table[aria-label="${name}"]`);
      expect(named('آنالیزهای استاندارد MI-100')?.classList).toContain('table--labelled-title');
      expect(named('اجزای روش تولید MI-100')?.classList).not.toContain('table--labelled-title');
    });

    it('says when the product has none', async () => {
      const { fixture } = await openPage({ mis: [] });
      const root = await openTab(fixture, 'روش‌های تولید (MI)');

      expect(root.textContent).toContain('برای این محصول هنوز روش تولیدی تعریف نشده است.');
    });

    it('offers a retry, and no count, when the MIs could not be read', async () => {
      const { fixture } = await openPage({ mis: 'fails' });
      const root = await openTab(fixture, 'روش‌های تولید (MI)');

      expect(text(all(root, '[role="tab"]')[1])).toBe('روش‌های تولید (MI)');
      expect(root.textContent).not.toContain('هنوز روش تولیدی');
      expect(button(root, 'افزودن روش تولید (MI)')).toBeUndefined();

      button(root, 'تلاش دوباره')!.click();
      answer();
      await fixture.whenStable();
      expect(headers(root)).toHaveLength(2);
    });

    it('defines an MI with the product fixed, and re-reads the page after it and its BOM', async () => {
      const { fixture } = await openPage();
      const root = await openTab(fixture, 'روش‌های تولید (MI)');
      const open = answerDialogs(
        new Map<unknown, unknown>([
          [MiFormDialog, anMi({ id: 'mi-3', miCode: 'MI-300' })],
          [OfferDialog, true],
          [StandardBomFormDialog, true],
        ]),
      );
      button(root, 'افزودن روش تولید (MI)')!.click();

      expect(open.mock.calls[0][1]?.data).toMatchObject({
        mode: 'create',
        lockedProductId: 'utp-1',
        products: PRODUCTS,
      });
      answer();
      await fixture.whenStable();
    });

    it.each([
      ['ویرایش', MiFormDialog, { mode: 'edit', mi: MIS[1] }, true],
      [
        'تعریف روش تولید (MI) مشابه',
        MiFormDialog,
        { mode: 'create', source: MIS[1], lockedProductId: 'utp-1' },
        undefined,
      ],
      [
        'تعریف آنالیز استاندارد',
        StandardBomFormDialog,
        { mode: 'create', mis: [MIS[1]], lockedMiId: 'mi-1' },
        true,
      ],
      ['حذف', ConfirmDeleteMiDialog, { mi: MIS[1] }, true],
    ])('«%s» opens its form for that MI', async (label, dialog, data, result) => {
      const { fixture } = await openPage();
      await openTab(fixture, 'روش‌های تولید (MI)');
      const panel = await openPanel(fixture);
      const open = answerDialogs(new Map([[dialog, result]]));
      button(panel, label)!.click();

      expect(open.mock.calls[0][0]).toBe(dialog);
      expect(open.mock.calls[0][1]?.data).toMatchObject(data);
      if (result !== undefined) {
        answer();
      }
      await fixture.whenStable();
      expect(headers(fixture.nativeElement as HTMLElement)).toHaveLength(2);
    });
  });

  describe('آنالیزهای استاندارد', () => {
    const summary = (root: HTMLElement): (string | null)[][] =>
      headers(root).map((header) =>
        ['mi-code', 'current', 'active'].map((part) => {
          const element = header.querySelector(`.standard-bom__${part}`);
          return element === null ? null : text(element);
        }),
      );

    it('lists them by MI code, then oldest first, telling current from active', async () => {
      const { fixture } = await openPage();
      const root = await openTab(fixture, 'آنالیزهای استاندارد');

      expect(summary(root)).toEqual([
        ['MI-100', null, 'فعال'],
        ['MI-100', 'جاری', 'غیرفعال'],
        ['MI-200', 'جاری', 'فعال'],
      ]);
    });

    it('shows each one’s weights and description in place', async () => {
      const { fixture } = await openPage();
      await openTab(fixture, 'آنالیزهای استاندارد');
      const panel = await openPanel(fixture, 1);

      expect(all(panel, 'tbody tr').map((row) => all(row, 'td').map(text))).toEqual([
        ['مغزی', 'مسی', '۱۲۰'],
        ['مغزی', 'قلع', '۳٫۵'],
      ]);
      expect(panel.textContent).toContain('پس از بازنگری');
    });

    async function chooseMi(fixture: ComponentFixture<unknown>, code: string): Promise<void> {
      (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>('mat-select')!.click();
      tick();
      all(document.body, 'mat-option')
        .find((option) => text(option) === code)!
        .click();
      await fixture.whenStable();
    }

    it('narrows them to one MI, for which a new one is then defined', async () => {
      const { fixture } = await openPage();
      const root = await openTab(fixture, 'آنالیزهای استاندارد');
      await chooseMi(fixture, 'MI-200');
      expect(summary(root)).toEqual([['MI-200', 'جاری', 'فعال']]);

      const open = answerDialogs(new Map());
      button(root, 'تعریف آنالیز استاندارد')!.click();
      expect(open.mock.calls[0][1]?.data).toEqual({
        mode: 'create',
        mis: [SECOND_MI],
        lockedMiId: 'mi-2',
      });
    });

    it('asks for the MI among the product’s own when none is chosen', async () => {
      const { fixture } = await openPage();
      const root = await openTab(fixture, 'آنالیزهای استاندارد');
      const open = answerDialogs(new Map());
      button(root, 'تعریف آنالیز استاندارد')!.click();

      expect(open.mock.calls[0][1]?.data).toEqual({ mode: 'create', mis: [MIS[1], MIS[0]] });
    });

    it('never takes unread standard BOMs for none, the MIs staying', async () => {
      const { fixture } = await openPage({ boms: 'fails' });
      const root = await openTab(fixture, 'آنالیزهای استاندارد');

      expect(text(root.querySelector('[role="alert"]'))).toContain(
        'آنالیزهای استاندارد بارگذاری نشد.',
      );
      expect(root.textContent).not.toContain('تعریف نشده است');

      await openTab(fixture, 'روش‌های تولید (MI)');
      expect(headers(root)).toHaveLength(2);
    });

    it.each([
      ['ویرایش', StandardBomFormDialog, { mode: 'edit', standardBom: OLD_BOM }],
      ['تعریف آنالیز مشابه', StandardBomFormDialog, { mode: 'create', source: OLD_BOM }],
      ['حذف', ConfirmDeleteStandardBomDialog, { standardBom: { id: 'bom-0', miCode: 'MI-100' } }],
    ])('«%s» acts on that one, then re-reads the page', async (label, dialog, data) => {
      const { fixture } = await openPage();
      await openTab(fixture, 'آنالیزهای استاندارد');
      const panel = await openPanel(fixture);
      const open = answerDialogs(new Map([[dialog, true]]));
      button(panel, label)!.click();

      expect(open.mock.calls[0][0]).toBe(dialog);
      expect(open.mock.calls[0][1]?.data).toMatchObject(data);
      answer();
      await fixture.whenStable();
    });
  });

  describe('writing the product', () => {
    it('edits it, re-reads the page, and marks its row in the list', async () => {
      const { fixture, root } = await openPage();
      const open = answerDialogs(new Map([[ProductFormDialog, true]]));
      button(root, 'ویرایش')!.click();

      expect(open.mock.calls[0][1]?.data).toEqual({ mode: 'edit', product: UTP });
      answer({ products: [{ ...UTP, fullName: 'نام تازه' }] });
      await fixture.whenStable();

      expect(text(root.querySelector('h1'))).toBe('نام تازه');
      expect(TestBed.inject(ProductListStore).state().mark).toEqual({
        productId: 'utp-1',
        change: 'edited',
      });
    });

    it.each([Role.management, Role.factory_manager, Role.system_admin])(
      'shows «طبقه‌بندی محصول» for a product writer (%s) on a product without a family',
      async (role) => {
        const { root } = await openPage({ id: NYY.id, mis: [] }, role);

        expect(button(root, 'طبقه‌بندی محصول')).toBeDefined();
      },
    );

    it('hides «طبقه‌بندی محصول» for a product with a family', async () => {
      const { root } = await openPage();

      expect(button(root, 'ویرایش')).toBeDefined();
      expect(button(root, 'طبقه‌بندی محصول')).toBeUndefined();
    });

    it('hides «طبقه‌بندی محصول» for a role that can’t write products', async () => {
      await signInAs(Role.reporter, http());
      const fixture = TestBed.createComponent(ProductProfilePage);
      fixture.componentRef.setInput('id', NYY.id);
      answer({ id: NYY.id, mis: [] });
      await fixture.whenStable();
      const root = fixture.nativeElement as HTMLElement;

      expect(text(root.querySelector('h1'))).toBe(NYY.fullName);
      expect(button(root, 'طبقه‌بندی محصول')).toBeUndefined();
    });

    it('classifies it, re-reads the page, which no longer offers to, and marks its row', async () => {
      const { fixture, root } = await openPage({ id: NYY.id, mis: [] });
      const open = answerDialogs(new Map([[ProductFormDialog, true]]));
      button(root, 'طبقه‌بندی محصول')!.click();

      expect(open.mock.calls[0][1]?.data).toEqual({ mode: 'classify', product: NYY });
      answer({ id: NYY.id, mis: [], products: [{ ...UTP, id: NYY.id }] });
      await fixture.whenStable();

      expect(text(root.querySelector('h1'))).toBe(UTP.fullName);
      expect(button(root, 'طبقه‌بندی محصول')).toBeUndefined();
      expect(TestBed.inject(ProductListStore).state().mark).toEqual({
        productId: NYY.id,
        change: 'edited',
      });
      // Its own button is gone, and would have taken the focus with it.
      expect(document.activeElement).toBe(button(root, 'ویرایش'));
    });

    it('leaves the page as it is when the classification is cancelled', async () => {
      const { fixture, root } = await openPage({ id: NYY.id, mis: [] });
      answerDialogs(new Map([[ProductFormDialog, '']]));
      button(root, 'طبقه‌بندی محصول')!.click();
      await fixture.whenStable();

      expect(button(root, 'طبقه‌بندی محصول')).toBeDefined();
    });

    it('goes on to a similar product once registered, and offers its MI', async () => {
      const { root } = await openPage();
      const registered = aProduct({ ...UTP, id: 'new' });
      const open = answerDialogs(new Map([[ProductFormDialog, registered]]));
      const navigate = vi.spyOn(TestBed.inject(Router), 'navigate');
      button(root, 'تعریف محصول مشابه')!.click();

      expect(open.mock.calls[0][1]?.data).toEqual({ mode: 'create', source: UTP });
      await vi.waitFor(() => expect(open.mock.calls.at(-1)?.[0]).toBe(OfferDialog));
      expect(navigate).toHaveBeenCalledWith(['/products', 'new']);
      expect(TestBed.inject(ProductListStore).state().mark?.productId).toBe('new');
    });

    it('stays on the product when a similar one is cancelled', async () => {
      const { fixture, root } = await openPage();
      const open = answerDialogs(new Map([[ProductFormDialog, '']]));
      const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
      button(root, 'تعریف محصول مشابه')!.click();
      await fixture.whenStable();

      expect(navigate).not.toHaveBeenCalled();
      expect(open.mock.calls.map(([dialog]) => dialog)).toEqual([ProductFormDialog]);
    });

    it('goes back to the list once deleted', async () => {
      const { root } = await openPage();
      answerDialogs(new Map([[ConfirmDeleteProductDialog, true]]));
      const navigate = vi.spyOn(TestBed.inject(Router), 'navigate');
      button(root, 'عملیات بیشتر')!.click();
      tick();
      all(document.body, '[role="menuitem"]')
        .find((item) => text(item) === 'حذف')!
        .click();

      await vi.waitFor(() => expect(navigate).toHaveBeenCalledWith(['/products']));
    });
  });
});
