import { d, Duration, Interaction, Task, Wait } from '@serenity-js/core';
import {
  Ensure,
  equals,
  isGreaterThan,
  isPresent,
  not,
  or,
} from '@serenity-js/assertions';
import { LastResponse, PostRequest, PutRequest, Send } from '@serenity-js/rest';
import { Attribute, Click, Enter, isVisible, Value } from '@serenity-js/web';
import { isGone } from '../common/is-gone';
import { readAsTheSystemAdmin } from '../common/observer';
import { personaIdentity } from '../common/personas';
import { WaitUntil } from '../common/polling';
import { EnsureProblemDetail } from '../common/problem-detail';
import { ProductClassificationPage } from '../ui/product-classification-page';
import { ProductsPage } from '../ui/products-page';
import { DeclineTheMiOffer } from './mi-offer';
import { LocateTheClassificationPage } from './product-classification-form';
import { readFamilies } from './product-classification-records';
import { rememberRegisteredProduct } from './product-details';
import {
  read,
  readFolders,
  readProducts,
  theProductNamed,
} from './product-folder-records';
import {
  byId,
  EnsureTheFormSaysTheFullNameIsTaken,
  ensuring,
  PlaceProductAtTheRoot,
  theNotedTree,
} from './product-tree';
import { WaitForTheProductFormToBeAnswered } from './products-form';
import { LocateProductsPage } from './products-page-visit';
import { OpenTheSimilarProductFormOf } from './similar-product';
import { ProductSummary } from './view-product-list';

/**
 * registring-temporary-product.feature (issue #152; contract in
 * `docs/superpowers/plans/2026-12-16-temporary-product-registration.md`): the System Admin's switch
 * for temporary product registration, and registering a product by its full name alone.
 *
 * Facts and preconditions are performed by the System Admin or an observer (`common/observer.ts`),
 * never by the actor under test, whose last response a following step may still judge.
 */

// ---------------------------------------------------------------------------------------------
// What a temporary product is

/** The full name the system stores for a name typed as `typed`: one star at its end, whether or not
 * the visitor wrote it. */
export const starred = (typed: string): string => `${withoutItsStar(typed)} *`;

const withoutItsStar = (name: string): string =>
  name
    .trim()
    .replace(/\s*\*$/, '')
    .trim();

const TEMPORARY_CODE = /^TMP-\d+$/;

/** Everything that makes a product temporary, its code aside. */
const traitsOf = ({
  name,
  fullName,
  naming,
  code,
  fullCode,
  folderId,
  familyId,
  familyName,
  attributes,
}: ProductSummary) => ({
  name,
  fullName,
  naming,
  folderId,
  familyId,
  familyName,
  attributes,
  hasATemporaryCode: TEMPORARY_CODE.test(code ?? ''),
  fullCodeIsItsCode: fullCode === code,
});

const traitsOfATemporaryProductNamed = (
  fullName: string,
): ReturnType<typeof traitsOf> => ({
  name: fullName,
  fullName,
  naming: 'manual',
  folderId: null,
  familyId: null,
  familyName: null,
  attributes: [],
  hasATemporaryCode: true,
  fullCodeIsItsCode: true,
});

// ---------------------------------------------------------------------------------------------
// The switch

const SWITCH = 'temporary-product-registration';

interface TheSwitch {
  enabled: boolean;
}

/** Whether temporary product registration is on now — for a step that chooses its door by it. Read
 * behind the scenes, so nobody's last response is overwritten. */
export const temporaryRegistrationIsOn = async (): Promise<boolean> =>
  (await readAsTheSystemAdmin<TheSwitch>(SWITCH)).enabled;

export const SetTemporaryProductRegistration = {
  /** «{actor} ثبت محصول موقت را فعال / غیرفعال می کند» — the switch on `/product-classification`,
   * which moves only once the server has answered. */
  using: (enabled: boolean): Task => {
    const savedState = Attribute.called('aria-checked').of(
      ProductClassificationPage.temporaryProductSwitch(),
    );
    return Task.where(
      `#actor switches temporary product registration ${enabled ? 'on' : 'off'}`,
      LocateTheClassificationPage(),
      WaitUntil(
        ProductClassificationPage.temporaryProductSwitch(),
        isPresent(),
      ),
      // The state the page has read: clicked earlier, the switch could be turned the wrong way.
      WaitUntil(savedState, equals(String(!enabled))),
      Click.on(ProductClassificationPage.temporaryProductSwitch()),
      WaitUntil(savedState, equals(String(enabled))),
      Ensure.that(
        ProductClassificationPage.temporaryProductAlert(),
        not(isPresent()),
      ),
    );
  },

  /** «اینکه ثبت محصول موقت فعال باشد» and its like. */
  viaApiUsing: (enabled: boolean): Task =>
    Task.where(
      `#actor switches temporary product registration ${enabled ? 'on' : 'off'} (via API)`,
      AttemptToSetTemporaryProductRegistration(enabled),
      Ensure.that(LastResponse.status(), equals(200)),
      Ensure.that(LastResponse.body<TheSwitch>(), equals({ enabled })),
    ),
};

/** No expectation on the answer: the caller has one. */
export const AttemptToSetTemporaryProductRegistration = (
  enabled: boolean,
): Interaction => Send.a(PutRequest.to(SWITCH).with({ enabled }));

/** «ثبت محصول موقت (همچنان) فعال / غیرفعال باشد» — also the precondition «اینکه … غیرفعال باشد»,
 * which is checked rather than arranged: off is how the system starts. */
export const EnsureTemporaryProductRegistrationIs = (
  enabled: boolean,
): Interaction =>
  Interaction.where(
    `#actor ensures temporary product registration is ${enabled ? 'on' : 'off'}`,
    async (actor) =>
      ensuring(
        actor,
        'whether temporary product registration is on',
        (await read<TheSwitch>(actor, SWITCH)).enabled,
        enabled,
      ),
  );

// ---------------------------------------------------------------------------------------------
// Registering

/** Whether the persona's role may register products: they reach the product form, anyone else is
 * tried over HTTP. */
export const mayRegisterProducts = (personaName: string): boolean =>
  ['مدیر سیستم', 'مدیر بازرسی', 'مدیر کارخانه'].includes(
    personaIdentity(personaName).role,
  );

/** The new product form on its temporary way, asking for a name and nothing else. Not
 * `products-form.ts#OpenNewProductForm`, which waits for the family select: with no family defined
 * there is none, and a temporary product needs none. */
const OpenTheTemporaryProductForm = (): Task =>
  Task.where(
    '#actor opens the new product form for a temporary product',
    LocateProductsPage(),
    Click.on(ProductsPage.addButton()),
    WaitUntil(ProductsPage.newProductFormHeading(), isVisible()),
    WaitUntil(
      ProductsPage.registrationWay('محصول موقت (بدون طبقه‌بندی)'),
      isPresent(),
    ),
    Click.on(ProductsPage.registrationWay('محصول موقت (بدون طبقه‌بندی)')),
    // Automatic naming, which the form opens with, has no name field: its arrival is the cue.
    WaitUntil(ProductsPage.nameField(), isPresent()),
    WaitUntil(ProductsPage.familySelect(), isGone()),
    WaitUntil(ProductsPage.namingChoices(), isGone()),
    WaitUntil(ProductsPage.pathPreview(), isGone()),
  );

const SubmitTheTemporaryProduct = (name: string): Task =>
  Task.where(
    d`#actor submits the temporary product "${name}"`,
    OpenTheTemporaryProductForm(),
    Enter.theValue(name).into(ProductsPage.nameField()),
    Click.on(ProductsPage.submitButton()),
    WaitForTheProductFormToBeAnswered(),
  );

export const RegisterTemporaryProduct = {
  /** «{actor} محصول موقت «…» را ثبت می کند» — through the form. A saved product closes it and is
   * followed by the MI offer, declined here; a refusal makes no offer, and fails here. */
  using: (name: string): Task =>
    Task.where(
      d`#actor registers temporary product "${name}"`,
      SubmitTheTemporaryProduct(name),
      DeclineTheMiOffer(),
      WaitUntil(ProductsPage.newProductFormHeading(), isGone()),
    ),

  /** «{actor} محصول موقت «…» را ثبت کرده باشد» — answered with the temporary product, which is
   * remembered with its code. */
  viaApiUsing: (name: string): Task =>
    Task.where(
      d`#actor registers temporary product "${name}" (via API)`,
      AttemptToRegisterTemporaryProduct.viaApiUsing(name),
      RememberTheTemporaryProductNamed(starred(name)),
    ),
};

export const AttemptToRegisterTemporaryProduct = {
  /** No expectation on the answer: the caller has one. */
  viaApiUsing: (name: string): Interaction =>
    Send.a(PostRequest.to('temporary-products').with({ name })),

  /** «{actor} تلاش می کند محصول موقت «…» را ثبت کند» with the name taken: the form stays open and
   * says so, naming the starred name. */
  withATakenName: (name: string): Task =>
    Task.where(
      d`#actor attempts to register temporary product "${name}", whose name is taken`,
      SubmitTheTemporaryProduct(name),
      EnsureTheNewProductFormIsStillOpen(),
      EnsureTheFormSaysTheFullNameIsTaken(starred(name)),
    ),
};

/** How long a «روش ثبت» that should never come is watched for: the form reads the switch each time
 * it opens, and shows nothing while it waits for the answer. */
const NO_CHOICE_WATCH = Duration.ofMilliseconds(1_500);

/**
 * «{actor} تلاش می کند از روی محصول «…» محصول مشابهی بدون خانواده با نام «…» ثبت کند» while
 * temporary registration is off: the source's form offers no way but the classified one, so it is
 * saved with a manual name and no family, and refused.
 *
 * The caller makes sure a family is defined: without any, the form has no family select to show the
 * error under.
 */
export const AttemptToRegisterASimilarProductWithoutAFamily = (
  sourceName: string,
  name: string,
): Task =>
  Task.where(
    d`#actor attempts to register "${name}", similar to "${sourceName}", without a family`,
    OpenTheSimilarProductFormOf(sourceName),
    WaitUntil(ProductsPage.familySelect(), isPresent()),
    WaitUntil(ProductsPage.nameField(), isPresent()),
    // Filled from the source before it is typed over — with its star or, as the design has it for
    // a temporary copy, without.
    WaitUntil(
      Value.of(ProductsPage.nameField()),
      or(equals(sourceName), equals(withoutItsStar(sourceName))),
    ),
    Wait.for(NO_CHOICE_WATCH),
    Ensure.that(ProductsPage.registrationWays(), not(isPresent())),
    Enter.theValue(name).into(ProductsPage.nameField()),
    Click.on(ProductsPage.submitButton()),
    WaitForTheProductFormToBeAnswered(),
    EnsureTheNewProductFormIsStillOpen(),
    Ensure.that(ProductsPage.fieldErrors().count(), isGreaterThan(0)),
  );

/** What a refusal in the browser leaves behind: the form, with what was typed. */
export const EnsureTheNewProductFormIsStillOpen = (): Task =>
  Task.where(
    '#actor ensures the new product form is still open',
    Ensure.that(ProductsPage.newProductFormHeading(), isPresent()),
    Ensure.that(ProductsPage.submitButton(), isPresent()),
  );

// ---------------------------------------------------------------------------------------------
// The temporary products a precondition registered

const codesGivenByName = new Map<string, string>();

/** Run before every scenario: nothing remembered outlives it. */
export const forgetTheTemporaryProducts = (): void => {
  codesGivenByName.clear();
};

const RememberTheTemporaryProductNamed = (fullName: string): Interaction =>
  Interaction.where(
    d`#actor remembers temporary product "${fullName}"`,
    async (actor) => {
      await Ensure.that(LastResponse.status(), equals(201)).performAs(actor);
      const product = await actor.answer(LastResponse.body<ProductSummary>());
      await ensuring(
        actor,
        d`what the answer says of "${fullName}"`,
        traitsOf(product),
        traitsOfATemporaryProductNamed(fullName),
      );
      rememberRegisteredProduct({ id: product.id, name: fullName });
      codesGivenByName.set(fullName, product.code ?? '');
    },
  );

/** «محصولاتی با کدهای موقت «TMP-1، TMP-3» در ریشه درخت باشند» — their names are nobody's concern. */
export const PlaceTemporaryProductsWithCodes = (codes: string[]): Task =>
  Task.where(
    d`#actor makes sure products coded ${codes} are at the root`,
    ...codes.map((code) => PlaceProductAtTheRoot(`محصول تست ${code} *`, code)),
  );

// Checked, not arranged: no step before them registers any.

/** «هیچ خانواده محصولی تعریف نشده باشد» */
export const EnsureNoFamilyIsDefined = (): Interaction =>
  Interaction.where(
    '#actor ensures no product family is defined',
    async (actor) =>
      ensuring(
        actor,
        'the product families defined',
        (await readFamilies(actor)).map(({ name }) => name),
        [],
      ),
  );

/** «هیچ محصولی با کد موقت ثبت نشده باشد» */
export const EnsureNoProductHasATemporaryCode = (): Interaction =>
  Interaction.where(
    '#actor ensures no product has a temporary code',
    async (actor) =>
      ensuring(
        actor,
        'the products with a temporary code',
        (await readProducts(actor))
          .filter(({ code }) => TEMPORARY_CODE.test(code ?? ''))
          .map(({ fullName }) => fullName),
        [],
      ),
  );

// ---------------------------------------------------------------------------------------------
// Facts

/** What a registration in the browser did, judged by its own step: of everything registered since
 * the tree was noted, there is the one temporary product, starred. */
export const EnsureTheOneNewProductIsTheTemporary = (
  fullName: string,
): Interaction =>
  Interaction.where(
    d`#actor ensures the one new product is the temporary "${fullName}"`,
    async (actor) => {
      const before = new Set(theNotedTree().products.map(({ id }) => id));
      await ensuring(
        actor,
        'the products registered since the tree was noted',
        (await readProducts(actor))
          .filter(({ id }) => !before.has(id))
          .map(traitsOf),
        [traitsOfATemporaryProductNamed(fullName)],
      );
    },
  );

/** «محصول «…» (با کد «…») (بدون خانواده و ویژگی) در ریشه درخت ثبت شده باشد» */
export const EnsureTheTemporaryProductIsAtTheRoot = (
  fullName: string,
  code?: string,
): Interaction =>
  Interaction.where(
    d`#actor ensures temporary product "${fullName}" is at the root`,
    async (actor) => {
      const product = await theProductNamed(actor, fullName);
      await ensuring(
        actor,
        d`what product "${fullName}" is`,
        traitsOf(product),
        traitsOfATemporaryProductNamed(fullName),
      );
      if (code !== undefined) {
        await ensuring(
          actor,
          d`the code of product "${fullName}"`,
          product.code,
          code,
        );
      }
    },
  );

/** «محصول «…» با همان کد موقت در ریشه درخت باشد» — the code it was registered with. */
export const EnsureTheTemporaryProductKeepsItsCode = (
  fullName: string,
): Interaction => {
  const code = codesGivenByName.get(fullName);
  if (code === undefined) {
    throw new Error(
      `No precondition of this scenario registered temporary product "${fullName}".`,
    );
  }
  return EnsureTheTemporaryProductIsAtTheRoot(fullName, code);
};

/** «هیچ پوشه جدیدی در درخت ساخته نشده باشد» — every folder as noted, and no other. */
export const EnsureNoFolderWasMade = (): Interaction =>
  Interaction.where(
    '#actor ensures the folders of the product tree are unchanged',
    async (actor) =>
      ensuring(
        actor,
        'every folder, by id',
        byId(await readFolders(actor)),
        byId(theNotedTree().folders),
      ),
  );

/** «به او گفته شود که ثبت محصول موقت غیرفعال است» — every such attempt goes over the API. */
export const EnsureToldTemporaryRegistrationIsOff = (): Task =>
  EnsureProblemDetail(409, 'temporary-product-registration-disabled');
