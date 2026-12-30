import { BeforeStep, DataTable, Given, When, Then } from '@cucumber/cucumber';
import {
  Actor,
  actorCalled,
  actorInTheSpotlight,
  Task,
} from '@serenity-js/core';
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
  CancelTheProductForm,
  CloseTheProductForm,
  EnsureProductIsUnchangedSinceNoted,
  EnsureTheNewProductFormIsOpenWithName,
  EnsureTheNewProductFormIsOpenWithManualName,
  NoteTheProduct,
  OpenTheSimilarProductFormOf,
  RegisterSimilarProduct,
} from '../../screenplay/bom-registration/similar-product';
import {
  EnsureTheAttemptWasRefusedWith,
  NoteTheProductTree,
} from '../../screenplay/bom-registration/product-tree';
import {
  EnsureTheProductProfileListsTheMis,
  EnsureTheProductProfileOffersEditAndSimilarProduct,
  EnsureTheProductProfileSaysThereIsNoMi,
  EnsureTheProductProfileShowsTheName,
  EnsureTheProductProfileShowsThePath,
  OpenTheProductProfile,
  RenameProductFromItsProfile,
} from '../../screenplay/bom-registration/product-profile';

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

// قانون: فقط مدیر بازرسی و مدیر سیستم مجاز به ثبت، ویرایش یا حذف محصول هستند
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

When(
  '{actor} تلاش می کند نام محصول {string} را به {string} تغییر دهد',
  (actor: Actor, name: string, newName: string) => {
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

// An outcome after «انتظار می رود» (issue #110's correction, issue #133's similar product); a
// precondition after a `Given` (the MI feature's «محصول "کابل NYM" …») — told apart by the keyword.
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
    const details = freshProductDetails({ name });
    rememberAttempt<NewProductDetails>(details);
    return actor.attemptsTo(AttemptToRegisterProductWithoutAName(details));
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

// قانون: فقط مدیر بازرسی، مدیر کارخانه و مدیر سیستم مجاز به ثبت … محصول، جز، مواد اولیه، روش تولید و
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

// قانون: محصول مشابه به طور پیش فرض خانواده و مقادیر ویژگی های محصول مبنا را دارد و مقادیر آن قابل
// تغییر است (issue #149). The whole tree is noted as well: «محصول … تغییر نکرده باشد» is
// product-tree.steps.ts's. The new product is automatically named, so its name is not known here.
When(
  /^([^\s"]+) از روی محصول "([^"]*)" محصول مشابهی با ([^"]+) "([^"]*)" تعریف می کند$/,
  async (
    actorName: string,
    sourceName: string,
    attribute: string,
    value: string,
  ) => {
    await performAsTheSystemAdmin(NoteTheProductTree());
    return actsOnTheSimilarProductOf(
      actorCalled(actorName),
      sourceName,
      '',
      RegisterSimilarProduct.withAnotherValue(sourceName, attribute, value),
    );
  },
);

When('بدون ذخیره از فرم ثبت محصول انصراف می دهد', () =>
  actorInTheSpotlight().attemptsTo(CancelTheProductForm()),
);

When('فرم ثبت محصول را بدون ذخیره می بندد', () =>
  actorInTheSpotlight().attemptsTo(CloseTheProductForm()),
);

// Issue #136's composition corrections moved to the MI (registring-mi.steps.ts), with the
// weight, daily-BOM and audit facts they read.

// قانون: با کلیک روی یک محصول در فهرست محصولات، جزئیات کامل آن و روش های تولیدش نمایش داده می شود و
// ویرایش و تعریف محصول مشابه از همانجا در دسترس است (issue #139, on the product's own page since #151)
//
// **UI** for every `When` and every details `Then`: the scenarios are about what the product's page
// shows and the forms it opens (`product-profile.ts`); more of that page is
// browsing-products.steps.ts's. Reused, not redefined: the «… در پوشه … ثبت شده باشد» preconditions,
// «کامرانی وارد سیستم شده باشد», and the facts «محصول … در سیستم ثبت شده باشد» and «محصول … بدون
// تغییر …» (read over the API as یاشار; the similar product's source is noted first by
// `actsOnTheSimilarProductOf`, as from the row menu).

When(
  '{actor} روی محصول {string} در فهرست محصولات کلیک می کند',
  (actor: Actor, name: string) => actor.attemptsTo(OpenTheProductProfile(name)),
);

Then('در جزئیات محصول نام {string} نمایش داده شود', (name: string) =>
  actorInTheSpotlight().attemptsTo(EnsureTheProductProfileShowsTheName(name)),
);

Then('پوشه محصول در جزئیات آن {string} باشد', (folderPath: string) =>
  actorInTheSpotlight().attemptsTo(
    EnsureTheProductProfileShowsThePath(folderPath),
  ),
);

Then('روش های تولید جزئیات محصول به صورت زیر باشند:', (table: DataTable) =>
  actorInTheSpotlight().attemptsTo(
    EnsureTheProductProfileListsTheMis(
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
    actorInTheSpotlight().attemptsTo(EnsureTheProductProfileSaysThereIsNoMi()),
);

When(
  '{actor} از جزئیات محصول {string} نام آن را به {string} تغییر می دهد',
  (actor: Actor, name: string, newName: string) =>
    actor.attemptsTo(RenameProductFromItsProfile(name, newName)),
);

When(
  '{actor} از جزئیات محصول {string} محصول مشابهی با نام {string} ثبت می کند',
  (actor: Actor, sourceName: string, newName: string) =>
    actsOnTheSimilarProductOf(
      actor,
      sourceName,
      newName,
      RegisterSimilarProduct.namedFromTheProfileOf(sourceName, newName),
    ),
);

Then('ویرایش و تعریف محصول مشابه در جزئیات محصول به او پیشنهاد شود', () =>
  actorInTheSpotlight().attemptsTo(
    EnsureTheProductProfileOffersEditAndSimilarProduct(),
  ),
);

// قانون: محصول مشابه به طور پیش فرض حالت نام گذاری محصول مبنا را دارد و این حالت قابل تغییر است
// (issue #141)
//
// **UI**, like every similar-product action: the source's row menu opens the new product form,
// which takes the source's «نحوه نام‌گذاری» and name. The manual source «محصولی با نام دستی … در پوشه
// … ثبت شده باشد» and «محصول … در پوشه … در سیستم ثبت شده باشد» are product-tree.steps.ts's;
// «محصول … بدون تغییر …» is issue #133's, above.

Then('فرم ثبت محصول جدید با نام دستی {string} باز شود', (name: string) =>
  actorInTheSpotlight().attemptsTo(
    EnsureTheNewProductFormIsOpenWithManualName(name),
  ),
);

// The new product's name is its family's and values', which the outcome states.
When(
  '{actor} محصول مشابه {string} را با نام گذاری خودکار ثبت می کند',
  (actor: Actor, sourceName: string) =>
    actsOnTheSimilarProductOf(
      actor,
      sourceName,
      '',
      RegisterSimilarProduct.withAutomaticNaming(sourceName),
    ),
);
