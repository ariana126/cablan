import { BeforeStep, DataTable, Given, When, Then } from '@cucumber/cucumber';
import { Actor, actorInTheSpotlight, Task } from '@serenity-js/core';
import {
  freshProductDetails,
  NewProductDetails,
  rememberAttempt,
  theAttempt,
  theLastRegisteredProduct,
} from '../../screenplay/bom-registration/product-details';
import {
  AttemptToRegisterProductWithoutAName,
  EnsureNewProductWasNotRegistered,
  EnsureProductWasRegistered,
  EnsureProductWasStoredWithName,
  EnsureTheProductFormAsksForNoComposition,
  RegisterProduct,
  RegisterProductAndRememberIt,
  RegisterProductUnlessRegistered,
} from '../../screenplay/bom-registration/register-product';
import {
  EditProduct,
  EnsureProductWasEditedWith,
  EnsureProductWasNotEdited,
} from '../../screenplay/bom-registration/edit-product';
import {
  DeleteProduct,
  EnsureProductWasDeleted,
  EnsureProductWasNotDeleted,
} from '../../screenplay/bom-registration/delete-product';
import {
  EnsureMaterialIsRegistered,
  EnsureProductIsGone,
  EnsureProductIsRegistered,
  EnsureStandardBomIsRegistered,
} from '../../screenplay/bom-registration/record-dependencies';
import {
  CorrectProduct,
  EnsureTheRecordsOfMiBelongToProduct,
} from '../../screenplay/bom-registration/record-correction';
import { performAsTheSystemAdmin } from '../../screenplay/common/observer';
import { RegisterStandardBom } from '../../screenplay/bom-registration/register-standard-bom';
import { triedThrough } from '../../screenplay/common/refusal-door-context';
import {
  AcceptTheMiOffer,
  DeclineTheMiOffer,
  EnsureNoMiIsOffered,
  EnsureTheMiOfferAsks,
} from '../../screenplay/bom-registration/mi-offer';
import {
  CancelTheMiForm,
  EnsureMiBelongsToProduct,
  EnsureProductHasNoMi,
  EnsureTheMiFormIsOpenForProduct,
  EnsureTheProductOfTheMiFormIsLocked,
  EnsureTheStandardBomOfferOfTheMiAsks,
  RegisterMi,
  RegisterMiUnlessRegistered,
} from '../../screenplay/bom-registration/manufacturing-instruction';
import {
  theProductIsMeasuredAgainst,
  whatTheProductIsMeasuredAgainst,
} from '../../screenplay/common/product-baseline-context';
import {
  AttemptToRegisterSimilarProductUnchanged,
  CancelTheProductForm,
  EnsureTheNewProductFormIsInFolder,
  EnsureProductIsUnchangedSinceNoted,
  EnsureTheNewProductFormIsOpenWithName,
  EnsureTheNewProductFormIsOpenWithManualName,
  NoteTheProduct,
  OpenTheSimilarProductFormOf,
  RegisterSimilarProduct,
} from '../../screenplay/bom-registration/similar-product';
import {
  EnsureTheAttemptWasRefusedWith,
  NoteTheTreeProduct,
} from '../../screenplay/bom-registration/product-tree';
import {
  ownNameOf,
  parentPathOf,
  pathOf,
  segmentsOf,
} from '../../screenplay/bom-registration/product-path';
import {
  EnsureTheProductDetailsListTheMis,
  EnsureTheProductDetailsOfferEditAndSimilarProduct,
  EnsureTheProductDetailsSayThereIsNoMi,
  EnsureTheProductDetailsShowTheFolder,
  EnsureTheProductDetailsShowTheName,
  OpenTheProductDetails,
  RenameProductFromItsDetails,
} from '../../screenplay/bom-registration/product-details-dialog';

/** Whether the running step states an outcome (its keyword, or the one «و» continues, is «انتظار
 * می رود») — for the sentences this feature writes both as a precondition and as an outcome. */
let theStepStatesAnOutcome = false;

BeforeStep(({ pickleStep }) => {
  theStepStatesAnOutcome = String(pickleStep.type) === 'Outcome';
});

// سناریو: ثبت محصول جدید

When('{actor} محصول جدیدی با اطلاعات معتبر ثبت می کند', (actor: Actor) => {
  const details = freshProductDetails();
  rememberAttempt<NewProductDetails>(details);
  return actor.attemptsTo(RegisterProduct.using(details));
});

Then('محصول جدیدی در سیستم ثبت شده باشد', () =>
  actorInTheSpotlight().attemptsTo(
    EnsureProductWasRegistered(theAttempt<NewProductDetails>()),
  ),
);

// سناریو: ویرایش محصول
//
// This Given also backs "قانون: هر محصول حداقل یک جز دارد"'s "یک محصول با حداقل یک جز" wording,
// "قانون: هر جز حداقل یک مواد اولیه دارد"'s "یک جز با حداقل یک مواد اولیه"/"یک جز برای یک محصول"
// wording below, and "قانون: یک محصول می تواند بیش از یک جز داشته باشد" — every one of those is the
// same underlying fact (`freshProductDetails()` always creates exactly one component, itself
// carrying exactly one material), and `RegisterProductAndRememberIt` always remembers both the
// product and that component (`register-product.ts`'s own comment explains why).

Given('اینکه یک محصول در سیستم ثبت شده باشد', () =>
  actorInTheSpotlight().attemptsTo(
    RegisterProductAndRememberIt(freshProductDetails()),
  ),
);

When('{actor} اطلاعات آن محصول را ویرایش می کند', (actor: Actor) => {
  const target = theLastRegisteredProduct();
  const changes: Partial<NewProductDetails> = {
    name: freshProductDetails().name,
  };
  rememberAttempt<Partial<NewProductDetails>>(changes);
  return actor.attemptsTo(EditProduct.using(target.name, changes));
});

Then('اطلاعات ویرایش شده محصول در سیستم ثبت شده باشد', () =>
  actorInTheSpotlight().attemptsTo(
    EnsureProductWasEditedWith(theAttempt<Partial<NewProductDetails>>()),
  ),
);

// سناریو: حذف محصول

When('{actor} آن محصول را حذف می کند', (actor: Actor) =>
  actor.attemptsTo(DeleteProduct.using(theLastRegisteredProduct().name)),
);

Then('آن محصول از سیستم حذف شده باشد', () =>
  actorInTheSpotlight().attemptsTo(EnsureProductWasDeleted()),
);

// قانون: فقط مدیریت و مدیر سیستم مجاز به ثبت، ویرایش یا حذف محصول هستند
// (پیغام خطای عدم دسترسی نشان داده شود — تعریف شده در step-definitions/common.steps.ts)

When('{actor} تلاش می کند محصول جدیدی ثبت کند', (actor: Actor) => {
  const details = freshProductDetails();
  rememberAttempt<NewProductDetails>(details);
  return actor.attemptsTo(
    RegisterProduct.viaApiUsing(details),
    EnsureTheAttemptWasRefusedWith([403]),
  );
});

Then('محصول جدیدی ثبت نشده باشد', () =>
  actorInTheSpotlight().attemptsTo(EnsureNewProductWasNotRegistered()),
);

When('{actor} تلاش می کند اطلاعات آن محصول را ویرایش کند', (actor: Actor) =>
  actor.attemptsTo(
    EditProduct.viaApiUsing(theLastRegisteredProduct().id, {
      name: 'تلاش بدون دسترسی',
    }),
    EnsureTheAttemptWasRefusedWith([403]),
  ),
);

// Also covers "قانون: هر محصول حداقل یک جز دارد"'s "حذف تمام اجزای محصول" example below — same
// text, same file, no ambiguity risk (unlike the cross-file "جز ویرایش نشده باشد"/"جز جدیدی ثبت
// نشده باشد" steps shared with registring-component.feature via common.steps.ts).
Then('محصول ویرایش نشده باشد', () =>
  actorInTheSpotlight().attemptsTo(EnsureProductWasNotEdited()),
);

When('{actor} تلاش می کند آن محصول را حذف کند', (actor: Actor) =>
  actor.attemptsTo(DeleteProduct.viaApiUsing(theLastRegisteredProduct().id)),
);

Then('آن محصول از سیستم حذف نشده باشد', () =>
  actorInTheSpotlight().attemptsTo(EnsureProductWasNotDeleted()),
);

// The composition rules («هر جز حداقل یک مواد اولیه …», «… باید از قبل در سیستم ثبت شده باشند»)
// moved to the MI with the recipe: registring-mi.steps.ts.

// قانون: رقم های نام محصول با رقم انگلیسی ثبت می شوند، حتی اگر با رقم فارسی وارد شوند
//
// The When is active, so the form, typed as given («کابل برق NYY ۳x۲.۵»); the Then reads the
// stored name back over HTTP («کابل برق NYY 3x2.5»), so it proves what the system kept rather than
// what was typed.

When(
  '{actor} محصول جدیدی با نام {string} ثبت می کند',
  (actor: Actor, name: string) => {
    const details = freshProductDetails({ name });
    rememberAttempt<NewProductDetails>(details);
    return actor.attemptsTo(RegisterProduct.using(details));
  },
);

Then('محصول جدیدی با نام {string} در سیستم ثبت شده باشد', (name: string) =>
  actorInTheSpotlight().attemptsTo(EnsureProductWasStoredWithName(name)),
);

// قانون: محصول اجزا و مواد اولیه ندارد؛ اجزا و مواد اولیه هر گونه از محصول در روش تولید آن تعریف
// می شود (MI)
//
// «… محصول جدید … را ثبت می کند» (below) leaves the offer open; the form's «اجزا و مواد اولیه» are
// asked of nobody, which is read off the product form the registration used — no component picker
// or «افزودن جز» in it.

Then('فرم ثبت محصول از او اجزا و مواد اولیه نخواسته باشد', () =>
  actorInTheSpotlight().attemptsTo(EnsureTheProductFormAsksForNoComposition()),
);

// قانون: محصولی که روش تولید دارد، جز اصلاح هایی که مدیر سیستم مجاز به آن است، قابل حذف یا ویرایش
// نیست (issue #94, re-targeted at the MI)
//
// The deletion and the rename drive `/products` (a refusal leaves the dialog open, its alert saying
// which MI uses the product); preconditions and facts go through the API as the system admin. «…
// روش تولید … برای محصول … با جز … ثبت شده باشد» and «به او گفته شود که … در N روش تولید … استفاده
// شده است» live in ./registring-mi.steps.ts and ./common.steps.ts.

When(
  '{actor} تلاش می کند محصول {string} را حذف کند',
  (actor: Actor, name: string) => {
    triedThrough('browser');
    return actor.attemptsTo(DeleteProduct.using(name));
  },
);

Then('محصول {string} از سیستم حذف نشده باشد', (name: string) =>
  performAsTheSystemAdmin(EnsureProductIsRegistered(name)),
);

// Also product-tree.feature's in-use outline (the name named by its path): the product is noted
// first, so its «محصول … تغییر نکرده باشد» compares with how it stood.
When(
  '{actor} تلاش می کند نام محصول {string} را به {string} تغییر دهد',
  async (actor: Actor, name: string, newName: string) => {
    await performAsTheSystemAdmin(NoteTheTreeProduct(name));
    triedThrough('browser');
    return actor.attemptsTo(EditProduct.using(name, { name: newName }));
  },
);

Then('محصول {string} ویرایش نشده باشد', (name: string) =>
  performAsTheSystemAdmin(EnsureProductIsRegistered(name)),
);

// قانون: حذف یک محصول، اطلاعات دیگر را حذف نمی کند

When('{actor} محصول {string} را حذف می کند', (actor: Actor, name: string) =>
  actor.attemptsTo(DeleteProduct.using(name)),
);

Then('محصول {string} از سیستم حذف شده باشد', (name: string) =>
  performAsTheSystemAdmin(EnsureProductIsGone(name)),
);

// A precondition after a `Given` (the product made true with no MI: its MIs, if any, deleted — none
// is ever registered by then); an outcome after «انتظار می رود» — told apart by the keyword.
Then(
  'برای محصول {string} هیچ روش تولیدی ثبت نشده باشد',
  (productName: string) =>
    theStepStatesAnOutcome
      ? performAsTheSystemAdmin(EnsureProductHasNoMi(productName))
      : performAsTheSystemAdmin(
          RegisterProductUnlessRegistered(
            freshProductDetails({ name: productName }),
          ),
          EnsureProductHasNoMi(productName),
        ),
);

Then(
  'روش تولید {string} همچنان برای محصول {string} باشد',
  (miCode: string, productName: string) =>
    performAsTheSystemAdmin(EnsureMiBelongsToProduct(miCode, productName)),
);

// قانون: مدیر سیستم نام محصولی را که روش تولید دارد اصلاح می کند و اصلاح در همه اطلاعات و سوابق
// مرتبط آن اعمال می شود (issue #110)
//
// The correction drives `/products` — the edit dialog, then the correction confirmation it opens
// (`common/correction-confirmation.ts`); preconditions and facts go through the API as the system
// admin: the MI, its current standard BOM, the order's entry for the MI and the daily BOM all name
// the product by its new name.

When(
  '{actor} نام محصول {string} را به {string} تغییر می دهد و اعمال آن در اطلاعات و سوابق مرتبط را تایید می کند',
  (actor: Actor, currentName: string, newName: string) =>
    actor.attemptsTo(CorrectProduct.using(currentName, newName)),
);

Then(
  'روش تولید {string}، آنالیز استاندارد {string}، سفارش {string} و آنالیز روزانه {string} مربوط به محصول {string} باشند',
  (
    miCode: string,
    _standardBomMiCode: string,
    orderNumber: string,
    _dailyBomOrderNumber: string,
    productName: string,
  ) =>
    performAsTheSystemAdmin(
      EnsureTheRecordsOfMiBelongToProduct(miCode, orderNumber, productName),
    ),
);

// An outcome after «انتظار می رود» (issue #110's correction, issue #133's similar product, the
// product tree's similar product in a folder); a precondition after a `Given` (product-tree's
// «و محصول "شبکه › UTP › NEXANS" در سیستم ثبت شده باشد», the MI feature's «محصول "کابل NYM" …») —
// told apart by the keyword.
Then('محصول {string} در سیستم ثبت شده باشد', (name: string) =>
  theStepStatesAnOutcome
    ? performAsTheSystemAdmin(EnsureProductIsRegistered(name))
    : performAsTheSystemAdmin(
        RegisterProductUnlessRegistered(freshProductDetails({ name })),
      ),
);

// قانون: پس از ثبت موفق محصول جدید، تعریف روش تولید همان محصول به کاربر پیشنهاد می شود (issue
// #128, re-targeted at the MI)
//
// **UI throughout** for the actions — the offer exists only in the browser: the products page's new
// product form, then the offer dialog, then (accepted) the MI form with the product locked, and —
// once that MI is saved — the MI's own offer of a standard BOM. Facts about the system are read over
// the API as یاشار.

When(
  '{actor} محصول جدید {string} را ثبت می کند',
  (actor: Actor, name: string) => {
    const details = freshProductDetails({ name });
    rememberAttempt<NewProductDetails>(details);
    theProductIsMeasuredAgainst('as-registered');
    return actor.attemptsTo(RegisterProduct.leavingTheMiOfferOpen(details));
  },
);

When(
  '{actor} تلاش می کند محصول جدید {string} را بدون نام ثبت کند',
  (actor: Actor, name: string) => {
    rememberAttempt<NewProductDetails>(freshProductDetails({ name }));
    return actor.attemptsTo(AttemptToRegisterProductWithoutAName());
  },
);

// Two offers say «از او پرسیده شود …»: the product's (to define an MI) and the MI's (to define a
// standard BOM) — the question itself says which.
Then('از او پرسیده شود {string}', (question: string) =>
  actorInTheSpotlight().attemptsTo(
    question.includes('آنالیز استاندارد')
      ? EnsureTheStandardBomOfferOfTheMiAsks(question)
      : EnsureTheMiOfferAsks(question),
  ),
);

When('پیشنهاد تعریف روش تولید را می پذیرد', () =>
  actorInTheSpotlight().attemptsTo(AcceptTheMiOffer()),
);

When('پیشنهاد تعریف روش تولید را رد می کند', () =>
  actorInTheSpotlight().attemptsTo(DeclineTheMiOffer()),
);

Then('فرم ثبت روش تولید برای محصول {string} باز شود', (name: string) =>
  actorInTheSpotlight().attemptsTo(EnsureTheMiFormIsOpenForProduct(name)),
);

Then('محصول آن فرم قابل تغییر نباشد', () =>
  actorInTheSpotlight().attemptsTo(EnsureTheProductOfTheMiFormIsLocked()),
);

When(
  'روش تولید {string} را با متراژ استاندارد {string} و جز {string} از مواد اولیه {string} در آن فرم ثبت می کند',
  (
    miCode: string,
    standardLength: string,
    componentName: string,
    materialName: string,
  ) =>
    actorInTheSpotlight().attemptsTo(
      RegisterMi.inTheOpenForm({
        miCode,
        standardLength: Number(standardLength),
        recipe: [{ name: componentName, materials: [materialName] }],
      }),
    ),
);

When('بدون ذخیره از فرم ثبت روش تولید انصراف می دهد', () =>
  actorInTheSpotlight().attemptsTo(CancelTheMiForm()),
);

// Said of a product just registered through the browser (issue #128: one product of that name,
// as registered) and of the source of a «تعریف محصول مشابه» (issue #133: measured against how it
// stood before the action) — dispatched on `common/product-baseline-context.ts`.
Then('محصول {string} بدون تغییر در سیستم ثبت شده باشد', (name: string) =>
  performAsTheSystemAdmin(
    whatTheProductIsMeasuredAgainst() === 'as-noted'
      ? EnsureProductIsUnchangedSinceNoted(name)
      : EnsureProductIsRegistered(name),
  ),
);

Then('تعریف روش تولید به او پیشنهاد نشود', () =>
  actorInTheSpotlight().attemptsTo(EnsureNoMiIsOffered()),
);

// قانون: فقط مدیریت، مدیر کارخانه و مدیر سیستم مجاز به ثبت … محصول، جز، مواد اولیه، روش تولید و
// آنالیز استاندارد … هستند — «ثبت اطلاعات پایه توسط مدیر کارخانه» (issue #130)
//
// Active, so the browser, like every other registration of base data by its owner. The component,
// material, product and MI rows reuse their features' own steps. The standard-BOM row names an MI
// code and a product no step registered: a standard BOM is always *for* an MI, so the step makes
// the MI (for that product) true first, as the system admin over the API, then drives
// `/standard-boms`' form. Facts are read over the API as the system admin.

Then('مواد اولیه {string} در سیستم ثبت شده باشد', (name: string) =>
  performAsTheSystemAdmin(EnsureMaterialIsRegistered(name)),
);

When(
  '{actor} آنالیز استانداردی با کد MI {string} برای محصول {string} ثبت می کند',
  async (actor: Actor, miCode: string, productName: string) => {
    await performAsTheSystemAdmin(
      RegisterMiUnlessRegistered({ miCode, productName }),
    );
    return actor.attemptsTo(
      RegisterStandardBom.using(miCode, { active: true }),
    );
  },
);

Then('آنالیز استاندارد {string} در سیستم ثبت شده باشد', (miCode: string) =>
  performAsTheSystemAdmin(EnsureStandardBomIsRegistered(miCode)),
);

// قانون: تعریف محصول مشابه، محصول جدید و مستقلی بر اساس اطلاعات یک محصول موجود ثبت می کند و محصول
// مبنا را تغییر نمی دهد (issue #133)
//
// **UI** for every action, the «تلاش …» one included — the scenario is about the form: the source's
// row menu on `/products` («تعریف محصول مشابه») opens the new product form filled from it. Every
// action notes the source first (as یاشار), so «محصول … بدون تغییر …» compares with how it stood.
// «محصول جدیدی ثبت نشده باشد» counts the products named as the form was opened (the source's name),
// so a saved copy would be a second one. Facts are read over the API as یاشار; the «ترتیب اجزای
// محصول …», «مواد اولیه … در جز …» and «محصول … در سیستم ثبت شده باشد» outcomes are issue #122's
// and #110's steps above, and «پیغام خطای حداقل یک جز …» this feature's own.

/** Every similar-product action: the source noted, its baseline set, the attempt remembered. */
const actsOnTheSimilarProductOf = async (
  actor: Actor,
  sourceName: string,
  attemptedName: string,
  action: Task,
) => {
  await performAsTheSystemAdmin(NoteTheProduct(sourceName));
  theProductIsMeasuredAgainst('as-noted');
  rememberAttempt<NewProductDetails>({ name: attemptedName, components: [] });
  return actor.attemptsTo(action);
};

When(
  '{actor} تعریف محصول مشابه {string} را انتخاب می کند',
  (actor: Actor, sourceName: string) =>
    actsOnTheSimilarProductOf(
      actor,
      sourceName,
      sourceName,
      OpenTheSimilarProductFormOf(sourceName),
    ),
);

Then('فرم ثبت محصول جدید با نام {string} باز شود', (name: string) =>
  actorInTheSpotlight().attemptsTo(EnsureTheNewProductFormIsOpenWithName(name)),
);

// «اجزای آن فرم به ترتیب …» is the MI form's now (registring-mi.steps.ts).

When(
  '{actor} محصول مشابه {string} را با نام {string} ثبت می کند',
  (actor: Actor, sourceName: string, newName: string) =>
    actsOnTheSimilarProductOf(
      actor,
      sourceName,
      newName,
      RegisterSimilarProduct.named(sourceName, newName),
    ),
);

// Product tree: the similar product opens in the source's folder, which may be changed (the last
// rule). «… محصول مشابه … را با نام … ثبت می کند» and «محصول … بدون تغییر …» are issue #133's,
// above; «پیغام خطای تکراری بودن نام …» is product-tree.steps.ts's, told the attempt went through the
// browser.

Then('پوشه فرم ثبت محصول جدید {string} باشد', (folderPath: string) =>
  actorInTheSpotlight().attemptsTo(
    EnsureTheNewProductFormIsInFolder(folderPath),
  ),
);

When(
  '{actor} محصول مشابه {string} را در پوشه {string} ثبت می کند',
  (actor: Actor, sourceName: string, folderPath: string) =>
    actsOnTheSimilarProductOf(
      actor,
      sourceName,
      `${folderPath} › ${ownNameOf(sourceName)}`,
      RegisterSimilarProduct.inFolder(sourceName, folderPath),
    ),
);

When(
  '{actor} تلاش می کند محصول مشابه {string} را بدون تغییر نام و پوشه ثبت کند',
  (actor: Actor, sourceName: string) => {
    triedThrough('browser');
    return actsOnTheSimilarProductOf(
      actor,
      sourceName,
      sourceName,
      AttemptToRegisterSimilarProductUnchanged(sourceName),
    );
  },
);

When('بدون ذخیره از فرم ثبت محصول انصراف می دهد', () =>
  actorInTheSpotlight().attemptsTo(CancelTheProductForm()),
);

// Issue #136's composition corrections moved to the MI (registring-mi.steps.ts), with the
// weight, daily-BOM and audit facts they read.

// قانون: با کلیک روی یک محصول در درخت محصولات، جزئیات کامل آن نمایش داده می شود و ویرایش و تعریف
// محصول مشابه از همانجا در دسترس است (issue #139)
//
// **UI** for every `When` and every details `Then`: the scenarios are about what the details dialog
// shows and the doors it opens (`product-details-dialog.ts`). Its «ویرایش» / «تعریف محصول مشابه»
// open the existing product form, so the rename and the similar product continue as the node menu's
// do. Reused, not redefined: the «… با ترتیب اجزای …» and «… در پوشه … ثبت شده باشد» preconditions,
// «کامرانی وارد سیستم شده باشد», and the facts «محصول … در سیستم ثبت شده باشد», «ترتیب اجزای محصول
// … … باشد» and «محصول … بدون تغییر …» (read over the API as یاشار; the similar product's source is
// noted first by `actsOnTheSimilarProductOf`, as from the node menu).

When(
  '{actor} روی محصول {string} در درخت محصولات کلیک می کند',
  (actor: Actor, path: string) => actor.attemptsTo(OpenTheProductDetails(path)),
);

Then('در جزئیات محصول نام {string} نمایش داده شود', (path: string) =>
  actorInTheSpotlight().attemptsTo(EnsureTheProductDetailsShowTheName(path)),
);

Then('پوشه محصول در جزئیات آن {string} باشد', (folderPath: string) =>
  actorInTheSpotlight().attemptsTo(
    EnsureTheProductDetailsShowTheFolder(folderPath),
  ),
);

Then('روش های تولید جزئیات محصول به صورت زیر باشند:', (table: DataTable) =>
  actorInTheSpotlight().attemptsTo(
    EnsureTheProductDetailsListTheMis(
      table.hashes().map((row) => ({
        miCode: row['کد MI'],
        standardLength: row['متراژ استاندارد'],
      })),
    ),
  ),
);

Then(
  'در جزئیات محصول گفته شود که برای این محصول هنوز روش تولیدی تعریف نشده است',
  () =>
    actorInTheSpotlight().attemptsTo(EnsureTheProductDetailsSayThereIsNoMi()),
);

When(
  '{actor} از جزئیات محصول {string} نام آن را به {string} تغییر می دهد',
  (actor: Actor, path: string, newName: string) =>
    actor.attemptsTo(RenameProductFromItsDetails(path, newName)),
);

When(
  '{actor} از جزئیات محصول {string} محصول مشابهی با نام {string} ثبت می کند',
  (actor: Actor, sourceName: string, newName: string) =>
    actsOnTheSimilarProductOf(
      actor,
      sourceName,
      newName,
      RegisterSimilarProduct.namedFromTheDetailsOf(sourceName, newName),
    ),
);

Then('ویرایش و تعریف محصول مشابه در جزئیات محصول به او پیشنهاد شود', () =>
  actorInTheSpotlight().attemptsTo(
    EnsureTheProductDetailsOfferEditAndSimilarProduct(),
  ),
);

// قانون: محصول مشابه به طور پیش فرض حالت نام گذاری محصول مبنا را دارد و این حالت قابل تغییر است
// (issue #141)
//
// **UI**, like every similar-product action: the source's node menu opens the new product form,
// which takes the source's «نحوه نام‌گذاری» and name. The manual source is product-tree's «اینکه
// محصولی با نام دستی … در پوشه … ثبت شده باشد», and «نام کامل محصول «path» «…» باشد» is
// product-tree.steps.ts's; «محصول … بدون تغییر …» is issue #133's, above.

Then('فرم ثبت محصول جدید با نام دستی {string} باز شود', (name: string) =>
  actorInTheSpotlight().attemptsTo(
    EnsureTheNewProductFormIsOpenWithManualName(name),
  ),
);

When(
  '{actor} محصول مشابه {string} را با نام گذاری بر اساس مسیر و عبارت تکمیلی {string} ثبت می کند',
  (actor: Actor, sourceName: string, closingPhrase: string) =>
    actsOnTheSimilarProductOf(
      actor,
      sourceName,
      pathOf([...segmentsOf(parentPathOf(sourceName)), closingPhrase]),
      RegisterSimilarProduct.withPathNaming(sourceName, closingPhrase),
    ),
);
