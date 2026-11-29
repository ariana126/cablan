import { Before, DataTable, Given, Then, When } from '@cucumber/cucumber';
import { performAsTheSystemAdmin } from '../../screenplay/common/observer';
import { theProductIsMeasuredAgainst } from '../../screenplay/common/product-baseline-context';
import {
  CarryTheBrandsOverIntoProductNames,
  EnsureExactlyOneProductIsNamed,
  EnsureNoProductIsNamed,
  EnsureNoProductNameIsStarred,
  EnsureProductIsRegisteredWithCode,
  EnsureTheDailyBomsAre,
  EnsureTheProductsInFolderAre,
  forgetTheDailyBoms,
  RegisterLegacyStandardBomsForProduct,
  RegisterLegacyStandardBomsForThatProduct,
  RegisterProductInFolder,
  RegisterProductWithoutStandardBom,
  registerReviewedDailyBoms,
} from '../../screenplay/bom-registration/brand-carry-over';
import { EnsureStandardBomBelongsToProduct } from '../../screenplay/bom-registration/product-tree-correction';
import { EnsureProductIsUnchangedSinceNoted } from '../../screenplay/bom-registration/similar-product';

// قابلیت: انتقال برند به نام محصول (issue #142) — API throughout: the When is the one-time
// carry-over and every Then a fact, read as یاشار. See `screenplay/bom-registration/brand-carry-over.ts`.
//
// Reused from elsewhere, not redefined here: «سفارش … با کدهای MI … و … تعریف شده باشد»
// (`step-definitions/common.steps.ts`), «آنالیز استاندارد … مربوط به محصول … باشد»
// (`product-tree.steps.ts`), «محصول … بدون تغییر در سیستم ثبت شده باشد» (`registring-product.steps.ts`,
// dispatched on `common/product-baseline-context.ts`, which this feature's preconditions set to
// `as-noted`), and «سفارش … همچنان کدهای MI … و … را داشته باشد» (`planning/registring-order.steps.ts`).

Before(() => forgetTheDailyBoms());

// ---------------------------------------------------------------------------------------------
// Preconditions

Given(
  'اینکه پیش از انتقال برند، آنالیز استاندارد {string} با برند {string} برای محصول {string} با کد {string} ثبت شده باشد',
  (miCode: string, brand: string, productName: string, code: string) =>
    performAsTheSystemAdmin(
      RegisterLegacyStandardBomsForProduct(
        productName,
        [{ miCode, brand }],
        code,
      ),
    ),
);

Given(
  'اینکه پیش از انتقال برند، آنالیز استاندارد {string} با برند {string} برای محصول {string} ثبت شده باشد',
  (miCode: string, brand: string, productName: string) =>
    performAsTheSystemAdmin(
      RegisterLegacyStandardBomsForProduct(productName, [{ miCode, brand }]),
    ),
);

Given(
  'اینکه پیش از انتقال برند، آنالیزهای استاندارد {string}، {string} و {string} با برند {string} برای محصول {string} ثبت شده باشند',
  (
    first: string,
    second: string,
    third: string,
    brand: string,
    productName: string,
  ) =>
    performAsTheSystemAdmin(
      RegisterLegacyStandardBomsForProduct(
        productName,
        [first, second, third].map((miCode) => ({ miCode, brand })),
      ),
    ),
);

Given(
  'اینکه پیش از انتقال برند، آنالیز استاندارد {string} با برند {string} و آنالیز استاندارد {string} با برند {string} برای محصول {string} ثبت شده باشند',
  (
    firstMiCode: string,
    firstBrand: string,
    secondMiCode: string,
    secondBrand: string,
    productName: string,
  ) =>
    performAsTheSystemAdmin(
      RegisterLegacyStandardBomsForProduct(productName, [
        { miCode: firstMiCode, brand: firstBrand },
        { miCode: secondMiCode, brand: secondBrand },
      ]),
    ),
);

Given(
  'اینکه پیش از انتقال برند، محصول {string} با کد {string} بدون آنالیز استاندارد ثبت شده باشد',
  (name: string, code: string) => {
    theProductIsMeasuredAgainst('as-noted');
    return performAsTheSystemAdmin(
      RegisterProductWithoutStandardBom(name, code),
    );
  },
);

Given(
  'اینکه پیش از انتقال برند، محصول {string} بدون آنالیز استاندارد در ریشه درخت ثبت شده باشد',
  (name: string) => {
    theProductIsMeasuredAgainst('as-noted');
    return performAsTheSystemAdmin(RegisterProductWithoutStandardBom(name));
  },
);

Given(
  'اینکه پیش از انتقال برند، محصول {string} با کد {string} با جز {string} از مواد اولیه {string} در پوشه {string} ثبت شده باشد',
  (
    name: string,
    code: string,
    componentName: string,
    materialName: string,
    folder: string,
  ) =>
    performAsTheSystemAdmin(
      RegisterProductInFolder(name, code, componentName, materialName, folder),
    ),
);

Given(
  'آنالیز استاندارد {string} با برند {string} و سپس آنالیز استاندارد {string} با برند {string} برای آن ثبت شده باشند',
  (
    firstMiCode: string,
    firstBrand: string,
    secondMiCode: string,
    secondBrand: string,
  ) =>
    performAsTheSystemAdmin(
      RegisterLegacyStandardBomsForThatProduct([
        { miCode: firstMiCode, brand: firstBrand },
        { miCode: secondMiCode, brand: secondBrand },
      ]),
    ),
);

// «و آنالیز استاندارد … با برند … برای محصول … در ریشه درخت ثبت شده باشد» — an «و» continuation,
// so without «پیش از انتقال برند،», but the same pre-carry-over standard BOM.
Given(
  'آنالیز استاندارد {string} با برند {string} برای محصول {string} در ریشه درخت ثبت شده باشد',
  (miCode: string, brand: string, productName: string) =>
    performAsTheSystemAdmin(
      RegisterLegacyStandardBomsForProduct(productName, [{ miCode, brand }]),
    ),
);

Given('آنالیزهای روزانه زیر ثبت شده باشند:', (table: DataTable) =>
  registerReviewedDailyBoms(
    table.hashes().map((row) => ({
      orderNumber: row['شماره سفارش'],
      miCode: row['کد MI'],
      status: row['وضعیت تایید'],
    })),
  ),
);

// ---------------------------------------------------------------------------------------------
// The carry-over

When('برند آنالیزهای استاندارد به نام محصولات منتقل می شود', () =>
  performAsTheSystemAdmin(CarryTheBrandsOverIntoProductNames()),
);

// ---------------------------------------------------------------------------------------------
// Facts

Then(
  'محصول {string} با کد {string} در سیستم ثبت شده باشد',
  (fullName: string, code: string) =>
    performAsTheSystemAdmin(EnsureProductIsRegisteredWithCode(fullName, code)),
);

Then('فقط یک محصول {string} در سیستم ثبت شده باشد', (fullName: string) =>
  performAsTheSystemAdmin(EnsureExactlyOneProductIsNamed(fullName)),
);

Then(
  'آنالیزهای استاندارد {string}، {string} و {string} مربوط به محصول {string} باشند',
  (first: string, second: string, third: string, fullName: string) =>
    performAsTheSystemAdmin(
      ...[first, second, third].map((miCode) =>
        EnsureStandardBomBelongsToProduct(miCode, fullName),
      ),
    ),
);

Then('نام هیچ محصولی با ستاره علامت نخورده باشد', () =>
  performAsTheSystemAdmin(EnsureNoProductNameIsStarred()),
);

Then(
  'محصول {string} با کد {string} بدون تغییر در سیستم ثبت شده باشد',
  (name: string, code: string) =>
    performAsTheSystemAdmin(
      EnsureProductIsUnchangedSinceNoted(name),
      EnsureProductIsRegisteredWithCode(name, code),
    ),
);

Then(
  'محصولات زیر در پوشه {string} ثبت شده باشند',
  (folder: string, table: DataTable) =>
    performAsTheSystemAdmin(
      EnsureTheProductsInFolderAre(
        folder,
        table.hashes().map((row) => ({
          name: row['محصول'],
          code: row['کد'],
          composition: row['ترکیب'],
          miCode: row['آنالیز استاندارد'],
        })),
      ),
    ),
);

Then('محصول {string} دیگر در سیستم ثبت نشده باشد', (name: string) =>
  performAsTheSystemAdmin(EnsureNoProductIsNamed(name)),
);

Then('آنالیزهای روزانه زیر در سیستم ثبت شده باشند', (table: DataTable) =>
  performAsTheSystemAdmin(
    EnsureTheDailyBomsAre(
      table.hashes().map((row) => ({
        orderNumber: row['شماره سفارش'],
        miCode: row['کد MI'],
        productName: row['نام محصول'],
        status: row['وضعیت تایید'],
      })),
    ),
  ),
);
