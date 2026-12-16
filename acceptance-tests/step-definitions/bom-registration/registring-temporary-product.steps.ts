import { Before, Given, Then, When } from '@cucumber/cucumber';
import { Actor, actorCalled, actorInTheSpotlight } from '@serenity-js/core';
import { EnsureTheTemporaryProductEventWasRecorded } from '../../screenplay/audit-logging/temporary-product-audit';
import { attemptOnTheProductTree as attempts } from '../../screenplay/bom-registration/product-classification';
import { EnsureTheDefaultFamilyIsDefined } from '../../screenplay/bom-registration/product-classification-records';
import {
  NewProductDetails,
  rememberAttempt,
} from '../../screenplay/bom-registration/product-details';
import { itemsOf } from '../../screenplay/bom-registration/product-path';
import {
  EnsureNoNewProductWasRegistered,
  NoteTheProductTree,
} from '../../screenplay/bom-registration/product-tree';
import {
  AttemptToRegisterASimilarProductWithoutAFamily,
  AttemptToRegisterTemporaryProduct,
  AttemptToSetTemporaryProductRegistration,
  EnsureNoFamilyIsDefined,
  EnsureNoFolderWasMade,
  EnsureNoProductHasATemporaryCode,
  EnsureTemporaryProductRegistrationIs,
  EnsureTheOneNewProductIsTheTemporary,
  EnsureTheTemporaryProductIsAtTheRoot,
  EnsureTheTemporaryProductKeepsItsCode,
  EnsureToldTemporaryRegistrationIsOff,
  forgetTheTemporaryProducts,
  mayRegisterProducts,
  PlaceTemporaryProductsWithCodes,
  RegisterTemporaryProduct,
  SetTemporaryProductRegistration,
  starred,
  temporaryRegistrationIsOn,
} from '../../screenplay/bom-registration/temporary-product';
import {
  performAsAnObserverOtherThanTheActor as asAnObserver,
  performAsTheSystemAdmin as asTheSystemAdmin,
} from '../../screenplay/common/observer';
import { LogInAsPersona } from '../../screenplay/common/personas';
import { triedThrough } from '../../screenplay/common/refusal-door-context';
import { keepingTheSpotlight } from '../../screenplay/common/spotlight';

/**
 * registring-temporary-product.feature — a product registered by its full name alone while the
 * System Admin has temporary product registration switched on (issue #152, design
 * `docs/superpowers/specs/2026-12-16-temporary-product-registration-design.md`).
 *
 * Doors: the plain-voiced `When`s drive the switch on `/product-classification` and the form on
 * `/products`; preconditions, facts and the attempts the API alone can make go over HTTP. Every
 * registration notes the tree first and judges its own answer.
 *
 * Said here and defined elsewhere: a product at the root with a code, MIs («روش تولید … برای
 * محصول …»), the taken full name (product-tree.steps.ts); families, allowed values, «هیچ محصول
 * جدیدی ثبت نشده باشد» and «ساختار طبقه بندی …» (product-classification.steps.ts); the MI and daily
 * BOM `When`s (registring-mi.steps.ts); «محصول جدیدی ثبت نشده باشد» (registring-product.steps.ts);
 * orders, logins and access denied (common.steps.ts).
 */

Before(() => {
  forgetTheTemporaryProducts();
});

// ---------------------------------------------------------------------------------------------
// The switch

// Checked, not arranged: off is how a system starts, until the System Admin turns it on.
Given('اینکه ثبت محصول موقت غیرفعال باشد', () =>
  asTheSystemAdmin(EnsureTemporaryProductRegistrationIs(false)),
);

Given('اینکه ثبت محصول موقت فعال باشد', () =>
  asTheSystemAdmin(SetTemporaryProductRegistration.viaApiUsing(true)),
);

Given('اینکه ثبت محصول موقت فعال و سپس غیرفعال شده باشد', () =>
  asTheSystemAdmin(
    SetTemporaryProductRegistration.viaApiUsing(true),
    SetTemporaryProductRegistration.viaApiUsing(false),
  ),
);

Given('ثبت محصول موقت غیرفعال شده باشد', () =>
  asTheSystemAdmin(SetTemporaryProductRegistration.viaApiUsing(false)),
);

When('{actor} ثبت محصول موقت را فعال می کند', (actor: Actor) =>
  actor.attemptsTo(SetTemporaryProductRegistration.using(true)),
);

When('{actor} ثبت محصول موقت را غیرفعال می کند', (actor: Actor) =>
  actor.attemptsTo(SetTemporaryProductRegistration.using(false)),
);

When(
  '{actorName} تلاش می کند ثبت محصول موقت را فعال کند',
  (actorName: string) =>
    attempts(actorName, AttemptToSetTemporaryProductRegistration(true), [403]),
);

Then('ثبت محصول موقت فعال باشد', () =>
  asAnObserver(EnsureTemporaryProductRegistrationIs(true)),
);

Then('ثبت محصول موقت (همچنان )غیرفعال باشد', () =>
  asAnObserver(EnsureTemporaryProductRegistrationIs(false)),
);

// ---------------------------------------------------------------------------------------------
// Products and families beforehand

Given('محصولاتی با کدهای موقت {string} در ریشه درخت باشند', (codes: string) =>
  asTheSystemAdmin(PlaceTemporaryProductsWithCodes(itemsOf(codes))),
);

Given('هیچ خانواده محصولی تعریف نشده باشد', () =>
  asTheSystemAdmin(EnsureNoFamilyIsDefined()),
);

Given('هیچ محصولی با کد موقت ثبت نشده باشد', () =>
  asTheSystemAdmin(EnsureNoProductHasATemporaryCode()),
);

Given(
  '{actorName} محصول موقت {string} را ثبت کرده باشد',
  (actorName: string, name: string) =>
    keepingTheSpotlight(() =>
      actorCalled(actorName).attemptsTo(
        LogInAsPersona(actorName),
        RegisterTemporaryProduct.viaApiUsing(name),
      ),
    ),
);

// ---------------------------------------------------------------------------------------------
// Registering

When(
  '{actor} محصول موقت {string} را ثبت می کند',
  async (actor: Actor, name: string) => {
    await asTheSystemAdmin(NoteTheProductTree());
    await actor.attemptsTo(RegisterTemporaryProduct.using(name));
    return asAnObserver(EnsureTheOneNewProductIsTheTemporary(starred(name)));
  },
);

/**
 * One sentence, three refusals, told apart by who tries and whether the switch is on:
 * - a role that registers no products: 403, over the API;
 * - the switch off: 409, over the API — the form doesn't offer the way then;
 * - otherwise the name is taken, which the form says.
 */
When(
  '{actorName} تلاش می کند محصول موقت {string} را ثبت کند',
  async (actorName: string, name: string) => {
    if (mayRegisterProducts(actorName) && (await temporaryRegistrationIsOn())) {
      await asTheSystemAdmin(NoteTheProductTree());
      triedThrough('browser');
      return actorCalled(actorName).attemptsTo(
        AttemptToRegisterTemporaryProduct.withATakenName(name),
      );
    }
    rememberAttempt<NewProductDetails>({ name: starred(name), components: [] });
    await attempts(
      actorName,
      AttemptToRegisterTemporaryProduct.viaApiUsing(name),
      [mayRegisterProducts(actorName) ? 409 : 403],
    );
    // «محصول جدیدی ثبت نشده باشد» rests on the 403 alone.
    return asAnObserver(EnsureNoNewProductWasRegistered());
  },
);

// A family is defined first, so that the form has one to miss.
When(
  '{actorName} تلاش می کند از روی محصول {string} محصول مشابهی بدون خانواده با نام {string} ثبت کند',
  async (actorName: string, sourceName: string, name: string) => {
    await asTheSystemAdmin(
      EnsureTheDefaultFamilyIsDefined(),
      NoteTheProductTree(),
    );
    triedThrough('browser');
    return actorCalled(actorName).attemptsTo(
      AttemptToRegisterASimilarProductWithoutAFamily(sourceName, name),
    );
  },
);

// ---------------------------------------------------------------------------------------------
// Facts

Then(
  'محصول {string} با کد {string} (بدون خانواده و ویژگی )در ریشه درخت ثبت شده باشد',
  (fullName: string, code: string) =>
    asAnObserver(EnsureTheTemporaryProductIsAtTheRoot(fullName, code)),
);

Then('محصول {string} در ریشه درخت ثبت شده باشد', (fullName: string) =>
  asAnObserver(EnsureTheTemporaryProductIsAtTheRoot(fullName)),
);

Then('محصول {string} با همان کد موقت در ریشه درخت باشد', (fullName: string) =>
  asAnObserver(EnsureTheTemporaryProductKeepsItsCode(fullName)),
);

Then('هیچ پوشه جدیدی در درخت ساخته نشده باشد', () =>
  asAnObserver(EnsureNoFolderWasMade()),
);

Then('به او گفته شود که ثبت محصول موقت غیرفعال است', () =>
  actorInTheSpotlight().attemptsTo(EnsureToldTemporaryRegistrationIsOff()),
);

// A regular expression, since a product event's name has quotes inside its own.
Then(
  /^رویداد "(.*)" توسط (\S+) در رویدادهای سیستم ثبت شده باشد$/,
  (label: string, actorName: string) =>
    asAnObserver(EnsureTheTemporaryProductEventWasRecorded(label, actorName)),
);
