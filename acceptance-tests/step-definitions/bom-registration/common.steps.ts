import { Given, Then } from '@cucumber/cucumber';
import { actorInTheSpotlight } from '@serenity-js/core';
import { EnsureNewComponentWasNotRegistered } from '../../screenplay/bom-registration/register-component';
import { EnsureComponentWasNotEdited } from '../../screenplay/bom-registration/edit-component';
import { currentEditTarget } from '../../screenplay/common/edit-target';
import {
  NewStandardBomDetails,
  theAttempt as theStandardBomAttempt,
} from '../../screenplay/bom-registration/standard-bom-details';
import { EnsureStandardBomWasEditedWith } from '../../screenplay/bom-registration/edit-standard-bom';
import { theAttempt as theBomAttempt } from '../../screenplay/bom-registration/bom-details';
import {
  BomFormEdit,
  EnsureBomWasEditedWith,
} from '../../screenplay/bom-registration/edit-bom';
import { whatTheMiCodeErrorIsAbout } from '../../screenplay/common/mi-code-error-context';
import { EnsureTheMiFieldErrorIsShown } from '../../screenplay/bom-registration/manufacturing-instruction';
import { EnsureToldAnMiCodeMustBeChosen } from '../../screenplay/bom-registration/daily-bom-order';
import {
  EnsureMiStandardBomCount,
  EnsureNoMiUses,
  RegisterMiUnlessRegistered,
  ReplaceMaterialOfMi,
} from '../../screenplay/bom-registration/manufacturing-instruction';
import { declareTheMiHasNoStandardBom } from '../../screenplay/bom-registration/manufacturing-instruction-records';
import { performAsTheSystemAdmin } from '../../screenplay/common/observer';
import { EnsureToldTheRecordIsUsedIn } from '../../screenplay/common/record-dependents';

// Steps whose text recurs across more than one .feature file within bom-registration/ —
// defined once here so a per-file step-definitions file doesn't collide with another's.

// Shared, byte-for-byte, between registring-standard-bom.feature's "ویرایش آنالیز استاندارد"
// scenario and registring-bom.feature's own "ویرایش آنالیز روزانه" scenario — "اطلاعات ویرایش شده"
// means a changed description for one and a changed order number for the other, each with its own
// screenplay module (`edit-standard-bom.ts` vs `edit-bom.ts`), so this dispatches on whichever
// owner's own edit `When` last set `screenplay/common/edit-target.ts`'s `currentEditTarget()` —
// mirrors the `currentComponentOwner()`-style dispatch the "چند مواد اولیه ..." pair below already
// uses.
Then('اطلاعات ویرایش شده در سیستم ثبت شده باشد', () => {
  if (currentEditTarget() === 'bom') {
    return actorInTheSpotlight().attemptsTo(
      EnsureBomWasEditedWith(theBomAttempt<BomFormEdit>()),
    );
  }
  return actorInTheSpotlight().attemptsTo(
    EnsureStandardBomWasEditedWith(
      theStandardBomAttempt<Partial<NewStandardBomDetails>>(),
    ),
  );
});

// Shared by registring-component.feature (a standalone component was not registered) and
// registring-product.feature (a component was not registered under a product, via
// register-product.ts's `EnterNewProductDetails`/product-scoped `RegisterComponentForProduct`
// flows — see registring-product.steps.ts).
Then('جز جدیدی ثبت نشده باشد', () =>
  actorInTheSpotlight().attemptsTo(EnsureNewComponentWasNotRegistered()),
);

// Shared the same way, between registring-component.feature (a standalone component was not
// edited) and registring-product.feature (a component's materials were not all removed).
Then('جز ویرایش نشده باشد', () =>
  actorInTheSpotlight().attemptsTo(EnsureComponentWasNotEdited()),
);

// Issue #94 — a record other records use can be neither edited nor deleted. These sentences recur,
// byte for byte, across registring-material, registring-component and registring-product; each
// feature's own steps live in its own file. Preconditions and facts are set up and read by the
// system admin over the API (`record-dependencies.ts`).

// What the refusal told the actor — off the still-open dialog after a browser attempt, from the
// 409 after an API one (`common/refusal-door-context.ts`). The subject's own name is the Gherkin's
// reminder of what was refused; the entry asserted is the kind, its count and one name.

// «پیغام خطای کد MI نشان داده شود» — an MI's code left empty in its form (registring-mi), or a daily BOM registered over the API on an order with several MI
// codes and none chosen (registring-bom, issue #101: 400 `bom-mi-code-required`). Dispatched on
// `common/mi-code-error-context.ts`, set by each owning step.
Then('پیغام خطای کد MI نشان داده شود', () =>
  actorInTheSpotlight().attemptsTo(
    whatTheMiCodeErrorIsAbout() === 'daily-bom-registration'
      ? EnsureToldAnMiCodeMustBeChosen()
      : EnsureTheMiFieldErrorIsShown('کد MI'),
  ),
);

// Issue #94 re-targeted at the MI (plan `2026-12-07-manufacturing-information.md`, Q2): a component
// or material in use is one an MI's recipe names. Said alike by registring-component and
// registring-material (and «به او گفته شود …» by registring-product and product-tree too).
// Preconditions and facts go over HTTP as the system admin.

Then('{string} در هیچ روش تولیدی استفاده نشده باشد', (name: string) =>
  performAsTheSystemAdmin(EnsureNoMiUses(name)),
);

Given(
  'اینکه مواد اولیه {string} فقط در جز {string} روش تولید {string} استفاده شده باشد',
  (materialName: string, componentName: string, miCode: string) =>
    performAsTheSystemAdmin(
      RegisterMiUnlessRegistered({
        miCode,
        recipe: [{ name: componentName, materials: [materialName] }],
      }),
    ),
);

// Nothing before it registers a standard BOM, order or daily BOM for the MI; the declaration keeps
// any later precondition from registering a standard BOM for it.
Given(
  'روش تولید {string} در هیچ آنالیز استاندارد، سفارش یا آنالیز روزانه ای استفاده نشده باشد',
  (miCode: string) => {
    declareTheMiHasNoStandardBom(miCode);
    return performAsTheSystemAdmin(EnsureMiStandardBomCount(miCode, 0));
  },
);

Given(
  'مواد اولیه {string} در جز {string} روش تولید {string} با {string} جایگزین شده باشد',
  (
    materialName: string,
    componentName: string,
    miCode: string,
    replacementName: string,
  ) =>
    performAsTheSystemAdmin(
      ReplaceMaterialOfMi(miCode, componentName, materialName, replacementName),
    ),
);

Then(
  'به او گفته شود که {string} در {int} روش تولید {string} استفاده شده است',
  (_subject: string, count: number, miCode: string) =>
    actorInTheSpotlight().attemptsTo(
      EnsureToldTheRecordIsUsedIn({
        kind: 'manufacturing-instruction',
        count,
        name: miCode,
      }),
    ),
);
