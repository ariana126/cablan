import {
  AnswersQuestions,
  Check,
  d,
  Interaction,
  Question,
  QuestionAdapter,
  Task,
} from '@serenity-js/core';
import { WaitUntil } from '../common/polling';
import {
  Ensure,
  equals,
  isGreaterThan,
  isLessThan,
  isPresent,
} from '@serenity-js/assertions';
import { GetRequest, LastResponse, PostRequest, Send } from '@serenity-js/rest';
import { Click, Enter } from '@serenity-js/web';
import { BomsPage } from '../ui/boms-page';
import {
  ChooseMiCode,
  OpenNewBomForm,
  OpenNewBomFormFromTheHomePage,
  WaitForTheBomFormToBeAnswered,
} from './bom-form';
import { defineOrderAsTheSystemAdminUnlessDefined } from '../planning/define-order';
import {
  NewBomDetails,
  NewComponentInBom,
  freshBomDetailsFor,
  sampleLengthOf,
  freshTrackingNumber,
  freshWeightInGrams,
  rememberAttempt,
  rememberRegisteredBom,
  theAttempt,
} from './bom-details';
import { StandardBomSummary } from './view-standard-bom-list';
import { TheBomList, ViewBomList } from './view-bom-list';

/** What the daily-BOM form is filled with, besides the weights. */
type BomFormDetails = Pick<
  NewBomDetails,
  'orderNumber' | 'trackingNumber' | 'description' | 'sampleLength'
>;

export const registerRequestBody = (details: NewBomDetails) => ({
  ...legacyRegisterRequestBody(details),
  // Issue #143: required; `weight` below is the sample's, so 100 cm keeps it the per-metre one.
  sampleLength: sampleLengthOf(details),
});

/**
 * The body as it was before issue #143 — no `sampleLength`, the weights stored verbatim — which is
 * what the test-only `POST testing/boms/legacy-daily-boms` still takes.
 */
const legacyRegisterRequestBody = (details: NewBomDetails) => ({
  // Optional since issue #101: left out ("" here), the order's only MI code is taken.
  // `RegisterBomDto` (backend/src/modules/boms/infrastructure/http/controllers/bom/dto/
  // register-bom.dto.ts) takes the standard BOM's MI code, not its id — `boms` resolves it to an
  // id server-side via `GetStandardBomByMiCodeQuery`, deliberately never importing
  // `standard-boms`' own id-keyed lookup (see `backend/src/modules/boms/CLAUDE.md`'s "Why the
  // cross-module query is keyed by MI code, not by id"). `standardBomId` is a real field on
  // `NewBomDetails`/the read model, but only ever the *response*'s shape, never the request's.
  ...(details.standardBomMiCode !== ''
    ? { standardBomMiCode: details.standardBomMiCode }
    : {}),
  orderNumber: details.orderNumber,
  trackingNumber: details.trackingNumber,
  ...(details.description !== undefined
    ? { description: details.description }
    : {}),
  components: details.components.map((component) => ({
    componentId: component.componentId,
    materials: component.materials.map((material) => ({
      materialId: material.materialId,
      weight: material.weightInGrams,
    })),
  })),
});

/**
 * Reads the given standard BOM's CURRENT composition off an already-fetched `GET /standard-boms`
 * response (`LastResponse`) and turns it into a fresh, cloned composition (with real master
 * component/material ids, each material given a fresh weight) — the API-door equivalent of what
 * the real "new daily BOM" form is assumed to do automatically once a standard BOM is chosen by
 * its MI code (`bom-form.ts#ChooseMiCode`, `BomsPage.miCodeSelect`).
 * Mirrors `screenplay/bom-registration/register-standard-bom.ts#cloneProductComposition` exactly,
 * one level up the clone chain. Assumes a `Send.a(GetRequest.to('standard-boms'))` was already
 * performed by the same actor immediately before this runs.
 */
const cloneStandardBomComposition = async (
  actor: AnswersQuestions,
  standardBomId: string,
  standardBomMiCode: string,
  // Defaults to a fresh, arbitrary weight — every existing call site (registring-bom.feature's own
  // automation) leaves this unset, since no scenario there asserts a specific value. Given an
  // explicit lookup instead (keyed by BOTH component and material name, since a daily BOM can
  // legitimately reuse the same material name under two different components — e.g.
  // bom-reporting's own background fixtures, `screenplay/bom-reporting/bom-report-fixtures.ts`),
  // it's used instead — this is what lets that feature set up daily BOMs whose exact per-material
  // weights its detail-view assertions depend on ("جمع وزن مواد اولیه").
  weightForMaterial: (
    componentName: string,
    materialName: string,
  ) => number = () => freshWeightInGrams(),
): Promise<NewComponentInBom[]> => {
  const standardBoms = await actor.answer(
    LastResponse.body<StandardBomSummary[]>(),
  );
  const found = standardBoms.find(
    (standardBom) => standardBom.id === standardBomId,
  );
  if (!found) {
    throw new Error(
      `Standard BOM with MI code "${standardBomMiCode}" (${standardBomId}) was not found while ` +
        'cloning its composition into a new daily BOM.',
    );
  }
  return found.components.map((component) => ({
    componentId: component.id,
    componentName: component.name,
    materials: component.materials.map((material) => ({
      materialId: material.id,
      materialName: material.name,
      weightInGrams: weightForMaterial(component.name, material.name),
    })),
  }));
};

/**
 * Re-fetches `standardBom`'s current composition (purely to learn each material's *name* — the
 * one thing `BomsPage.weightField(materialName)` needs, since the real markup carries no other
 * stable per-material identity, mirroring `standard-bom-details.ts`'s own equivalent), then applies
 * `valueFor()` to every cloned material's weight field. A single generic helper, rather than one
 * function per value, because three call sites need this — a fresh valid weight
 * (`FillInClonedMaterialWeights`), an empty one, and a zero one (the two "وزن مواد اولیه" rules'
 * own registration-time negative examples, `register-bom.ts`'s exports below).
 */
const ForEachClonedMaterialWeightField = (
  description: string,
  standardBom: { id: string; miCode: string },
  valueFor: (componentName: string, materialName: string) => string,
): Interaction =>
  Interaction.where(description, async (actor) => {
    await Send.a(GetRequest.to('standard-boms')).performAs(actor);
    const standardBoms = await actor.answer(
      LastResponse.body<StandardBomSummary[]>(),
    );
    const found = standardBoms.find((s) => s.id === standardBom.id);
    if (!found) {
      throw new Error(
        `Standard BOM with MI code "${standardBom.miCode}" (${standardBom.id}) was not found ` +
          'while reaching its cloned material weight fields.',
      );
    }
    for (const component of found.components) {
      for (const material of component.materials) {
        // The composition is cloned once the order's MI code is chosen — after a lookup.
        // Within the component's group: a material may sit in two components (issue #143).
        await WaitUntil(
          BomsPage.weightFieldIn(component.name, material.name),
          isPresent(),
        ).performAs(actor);
        const weightField = await actor.answer(
          BomsPage.weightFieldIn(component.name, material.name),
        );
        await weightField.enterValue(valueFor(component.name, material.name));
      }
    }
  });

/**
 * Fills in a weight for every material the open daily BOM form has cloned from `standardBom` —
 * right after the standard BOM has been selected. A fresh, arbitrary one unless `weightForMaterial`
 * names it (see `cloneStandardBomComposition`'s parameter of the same name). Mirrors
 * `screenplay/bom-registration/register-standard-bom.ts#FillInClonedMaterialWeights`.
 */
const FillInClonedMaterialWeights = (
  standardBom: { id: string; miCode: string },
  weightForMaterial: (
    componentName: string,
    materialName: string,
  ) => number = () => freshWeightInGrams(),
): Interaction =>
  ForEachClonedMaterialWeightField(
    '#actor fills in a weight for each cloned material',
    standardBom,
    (componentName, materialName) =>
      `${weightForMaterial(componentName, materialName)}`,
  );

/**
 * Fills a weight into every weight field the open form shows — for a registration whose MI code the
 * form picked by itself (an order with one code), where the step names no standard BOM to learn the
 * material names from. Waits for the composition to appear first.
 */
const FillInEveryShownWeight = (): Task =>
  Task.where(
    '#actor fills in a weight for every material the form shows',
    WaitUntil(BomsPage.weightFields().count(), isGreaterThan(0)),
    Interaction.where('#actor types each weight', async (actor) => {
      for (const field of await actor.answer(BomsPage.weightFields())) {
        await field.enterValue(`${freshWeightInGrams()}`);
      }
    }),
  );

/**
 * Issue #101: the form starts from the order. «شماره سفارش» goes in first, and «کد MI» then offers
 * only that order's codes. `standardBom` given, its MI code is chosen and its cloned materials are
 * weighed by name; left out, the form's own pick is kept (an order with one code) and every shown
 * weight is filled.
 */
const FillInTheNewBomForm = (
  standardBom: { id: string; miCode: string } | undefined,
  details: BomFormDetails,
  weightForMaterial?: (componentName: string, materialName: string) => number,
): Task =>
  Task.where(
    d`#actor fills in the new daily BOM form for order "${details.orderNumber}"`,
    Enter.theValue(details.orderNumber).into(BomsPage.orderNumberField()),
    ...(standardBom ? [ChooseMiCode(standardBom.miCode)] : []),
    Enter.theValue(details.trackingNumber).into(BomsPage.trackingNumberField()),
    // Issue #143: the weights below are the sample's, measured on a sample of this length.
    Enter.theValue(`${sampleLengthOf(details)}`).into(
      BomsPage.sampleLengthField(),
    ),
    ...(details.description !== undefined
      ? [Enter.theValue(details.description).into(BomsPage.descriptionField())]
      : []),
    standardBom
      ? FillInClonedMaterialWeights(standardBom, weightForMaterial)
      : FillInEveryShownWeight(),
  );

/** Fills the open "new daily BOM" form with valid details and submits it — whichever way the
 * form was opened. */
const FillInAndSubmitTheNewBomForm = (
  standardBom: { id: string; miCode: string } | undefined,
  details: BomFormDetails,
  weightForMaterial?: (componentName: string, materialName: string) => number,
): Task =>
  Task.where(
    d`#actor fills in and submits the new daily BOM form`,
    FillInTheNewBomForm(standardBom, details, weightForMaterial),
    Click.on(BomsPage.submitButton()),
    WaitForTheBomFormToBeAnswered(),
  );

export const RegisterBom = {
  /**
   * Registers a daily BOM through the real "new daily BOM" form — the UI door this feature's
   * top-level "ثبت می کند" scenario, and every "قانون" example driven by نیکروش, drive. Since issue
   * #101 the order number comes first and `standardBom.miCode` is chosen among the order's codes,
   * which clones that standard BOM's current composition, leaving only a weight to fill in per
   * material (`FillInClonedMaterialWeights`). The order must already be defined with that MI code
   * (`planning/define-order.ts#defineOrderAsTheSystemAdminUnlessDefined`).
   *
   * `weightForMaterial` gives each line a specific weight, keyed by component and material name —
   * the preview rule's «آنالیز روزانه زیر را ... ثبت می کند:» table, whose differences depend on
   * the exact weights typed. Left unset, every line gets a fresh, arbitrary one.
   *
   * Success opens the daily BOM preview over the page (`bom-preview.ts`), and it stays open until
   * the visitor confirms or edits — this task leaves it so.
   */
  using: (
    standardBom: { id: string; miCode: string },
    details: BomFormDetails,
    weightForMaterial?: (componentName: string, materialName: string) => number,
  ): Task =>
    Task.where(
      d`#actor registers a new daily BOM for order "${details.orderNumber}" and MI code "${standardBom.miCode}"`,
      OpenNewBomForm(),
      FillInAndSubmitTheNewBomForm(standardBom, details, weightForMaterial),
    ),

  /**
   * «… آنالیز روزانه جدیدی برای سفارش … (بدون انتخاب کد MI) ثبت می کند» (issue #101) — the same form,
   * with «کد MI» left as the form set it: an order with one MI code has it pre-selected.
   */
  forOrderLeavingTheMiCodeAsPicked: (
    details: Pick<NewBomDetails, 'orderNumber' | 'trackingNumber'>,
  ): Task =>
    Task.where(
      d`#actor registers a new daily BOM for order "${details.orderNumber}" without choosing an MI code`,
      OpenNewBomForm(),
      FillInAndSubmitTheNewBomForm(undefined, details),
    ),

  /**
   * The same registration, begun from the home page's «ثبت آنالیز روزانه جدید» shortcut (issue
   * #79), which opens the very same form on `/boms` — so only the way in differs.
   */
  fromTheHomePageUsing: (
    standardBom: { id: string; miCode: string },
    details: BomFormDetails,
  ): Task =>
    Task.where(
      d`#actor registers a new daily BOM for standard BOM MI code "${standardBom.miCode}", starting from the home page`,
      OpenNewBomFormFromTheHomePage(),
      FillInAndSubmitTheNewBomForm(standardBom, details),
    ),

  /** The API door — used for background test-data setup and the access-denied "تلاش می کند" rule. */
  viaApiUsing: (details: NewBomDetails): Task =>
    Task.where(
      d`#actor registers a new daily BOM for standard BOM "${details.standardBomMiCode}" (via API)`,
      Send.a(PostRequest.to('boms').with(registerRequestBody(details))),
    ),
};

/**
 * Registers a daily BOM via the API — cloning `standardBom`'s current composition, fetched fresh —
 * and remembers it as "the last registered daily BOM" (`bom-details.ts`), for scenarios that go on
 * to edit or delete it, possibly as a *different* actor than the one performing this task. Used
 * for `Given` (passive-voiced) preconditions only; the feature's active-voiced scenarios drive the
 * UI instead (`RegisterBom.using`). Mirrors
 * `screenplay/bom-registration/register-standard-bom.ts#RegisterStandardBomAndRememberIt`.
 */
export const RegisterBomAndRememberIt = (
  standardBom: { id: string; miCode: string },
  overrides: Partial<
    Omit<NewBomDetails, 'standardBomId' | 'standardBomMiCode' | 'components'>
  > = {},
  /** See `cloneStandardBomComposition`'s own comment above — left unset by every
   * bom-registration call site, given explicitly by bom-reporting's own fixture setup. */
  weightForMaterial?: (componentName: string, materialName: string) => number,
): Task =>
  RegisterDraftedBomAndRememberIt(
    'boms',
    standardBom,
    overrides,
    weightForMaterial,
  );

/**
 * «پیش از تعریف سفارشات، آنالیزهای روزانه زیر ثبت شده باشند» (issue #101): a daily BOM as it was
 * registered before orders existed — through the test-only `POST testing/boms/legacy-daily-boms`
 * (body as `POST boms`, MI code required, the order rule bypassed; sent with the actor's token, so
 * it is registered by them). No order is defined for it.
 */
export const RegisterLegacyBomAndRememberIt = (
  standardBom: { id: string; miCode: string },
  overrides: Partial<
    Omit<NewBomDetails, 'standardBomId' | 'standardBomMiCode' | 'components'>
  > = {},
  /** The weights it is stored with, verbatim — it predates the sample length (issue #143). */
  weightForMaterial?: (componentName: string, materialName: string) => number,
): Task =>
  RegisterDraftedBomAndRememberIt(
    'testing/boms/legacy-daily-boms',
    standardBom,
    overrides,
    weightForMaterial,
  );

const RegisterDraftedBomAndRememberIt = (
  route: 'boms' | 'testing/boms/legacy-daily-boms',
  standardBom: { id: string; miCode: string },
  overrides: Partial<
    Omit<NewBomDetails, 'standardBomId' | 'standardBomMiCode' | 'components'>
  >,
  weightForMaterial?: (componentName: string, materialName: string) => number,
): Task => {
  let details!: NewBomDetails;
  return Task.where(
    d`#actor registers a new daily BOM for standard BOM "${standardBom.miCode}" (via ${route}) and remembers it`,
    Send.a(GetRequest.to('standard-boms')),
    Interaction.where(
      '#actor clones the standard BOM composition into fresh daily BOM details',
      async (actor) => {
        const composition = await cloneStandardBomComposition(
          actor,
          standardBom.id,
          standardBom.miCode,
          weightForMaterial,
        );
        details = freshBomDetailsFor(standardBom, composition, overrides);
      },
    ),
    Interaction.where('#actor submits the drafted daily BOM', async (actor) => {
      // Issue #101: a daily BOM is registered only for a defined order holding its MI code. Every
      // precondition in the suite registers through here, so the order is made true here, by the
      // System Admin, before the daily BOM — unless this is a legacy one, which predates orders.
      if (route === 'boms') {
        await defineOrderAsTheSystemAdminUnlessDefined(details.orderNumber, [
          standardBom.miCode,
        ]);
      }
      await Send.a(
        PostRequest.to(route).with(
          route === 'boms'
            ? registerRequestBody(details)
            : legacyRegisterRequestBody(details),
        ),
      ).performAs(actor);
    }),
    // Fails loudly, right here, if the request body doesn't match the backend's contract —
    // rather than silently "remembering" a daily BOM that was never created (`body.id` would be
    // `undefined` on a 4xx) and only surfacing as a confusing timeout several steps later, when
    // some other step waits for a row that was never registered.
    Ensure.that(LastResponse.status(), equals(201)),
    Interaction.where(
      '#actor remembers the registered daily BOM',
      async (actor) => {
        const body = await actor.answer(LastResponse.body<{ id: string }>());
        rememberRegisteredBom({
          id: body.id,
          standardBomId: standardBom.id,
          standardBomMiCode: standardBom.miCode,
          orderNumber: details.orderNumber,
          trackingNumber: details.trackingNumber,
        });
        rememberAttempt<NewBomDetails>(details);
      },
    ),
  );
};

/**
 * Issue #101's registration attempts, over HTTP: «… تلاش می کند آنالیز روزانه جدیدی برای سفارش …
 * با کد MI … / بدون انتخاب کد MI ثبت کند». The composition is cloned from `compositionOf` — the
 * standard BOM the MI code names, or, with none chosen, one of the order's — so only the order
 * rule can refuse it. `miCode` undefined sends no `standardBomMiCode`. No expectation on the answer.
 */
export const AttemptToRegisterBomForOrderViaApi = (
  orderNumber: string,
  miCode: string | undefined,
  compositionOf: { id: string; miCode: string },
): Task => {
  let details!: NewBomDetails;
  return Task.where(
    d`#actor attempts to register a daily BOM for order "${orderNumber}" with MI code "${miCode ?? '—'}" (via API)`,
    Send.a(GetRequest.to('standard-boms')),
    Interaction.where(
      '#actor clones the standard BOM composition into fresh daily BOM details',
      async (actor) => {
        const composition = await cloneStandardBomComposition(
          actor,
          compositionOf.id,
          compositionOf.miCode,
        );
        details = {
          ...freshBomDetailsFor(compositionOf, composition, {
            orderNumber,
            trackingNumber: freshTrackingNumber(),
          }),
          standardBomMiCode: miCode ?? '',
        };
        rememberAttempt<NewBomDetails>(details);
      },
    ),
    Interaction.where('#actor submits the drafted daily BOM', async (actor) => {
      await Send.a(
        PostRequest.to('boms').with(registerRequestBody(details)),
      ).performAs(actor);
    }),
  );
};

/**
 * The access-denied "تلاش می کند" rule's own attempt: drafts a fresh daily BOM cloning
 * `standardBom`'s composition and attempts to register it via the API, without remembering it as
 * registered (it never will be — `RolesGuard` rejects it before it reaches the domain). Mirrors
 * `screenplay/bom-registration/register-standard-bom.ts#AttemptToRegisterStandardBomForProductViaApi`.
 */
export const AttemptToRegisterBomForMiCodeViaApi = (standardBom: {
  id: string;
  miCode: string;
}): Task => {
  let details!: NewBomDetails;
  return Task.where(
    d`#actor attempts to register a new daily BOM for standard BOM "${standardBom.miCode}" (via API)`,
    Send.a(GetRequest.to('standard-boms')),
    Interaction.where(
      '#actor clones the standard BOM composition into fresh daily BOM details',
      async (actor) => {
        const composition = await cloneStandardBomComposition(
          actor,
          standardBom.id,
          standardBom.miCode,
        );
        details = freshBomDetailsFor(standardBom, composition);
        rememberAttempt<NewBomDetails>(details);
      },
    ),
    Interaction.where('#actor submits the drafted daily BOM', async (actor) => {
      await Send.a(
        PostRequest.to('boms').with(registerRequestBody(details)),
      ).performAs(actor);
    }),
  );
};

/**
 * Checked through the API, though the registration it follows went through the browser: a
 * successful registration opens the daily BOM preview over the list, and while that dialog is open
 * the CDK overlay marks the list `aria-hidden`, so its rows are unreachable by role
 * (`BomsPage.bomNamed`). The preview is what the visitor sees at that moment, and the preview rule
 * asserts it on its own; "registered" is a fact about the system, so it is read from `GET /boms` —
 * the same re-query `EnsureNewBomWasNotRegistered` makes.
 */
export const EnsureBomWasRegistered = (orderNumber: string): Task =>
  Task.where(
    d`#actor ensures daily BOM "${orderNumber}" was registered`,
    ViewBomList(),
    Ensure.that(CountOfBomsWithOrderNumber(orderNumber), equals(1)),
  );

/**
 * «آنالیز روزانه جدیدی با <فیلد> «…» در سیستم ثبت شده باشد» — reads the stored daily BOM back from
 * `GET boms` and compares one field with the value the system should have kept, which is not
 * necessarily the one typed: «ORD-۵۲۵۸» typed is «ORD-5258» stored.
 *
 * The daily BOM is found by the attempt's *other* identifier — its tracking number when the order
 * number is the field under test, its order number otherwise — since the field under test is
 * exactly the one whose stored form is in question.
 */
export const EnsureBomWasRegisteredWith = (
  attempt: Pick<NewBomDetails, 'orderNumber' | 'trackingNumber'>,
  field: 'orderNumber' | 'trackingNumber' | 'description',
  expected: string,
): Task => {
  const [identifiedBy, identifier] =
    field === 'orderNumber'
      ? (['trackingNumber', attempt.trackingNumber] as const)
      : (['orderNumber', attempt.orderNumber] as const);
  return Task.where(
    d`#actor ensures the new daily BOM was registered with ${field} "${expected}"`,
    ViewBomList(),
    Ensure.that(
      StoredValueOfTheBomWith(identifiedBy, identifier, field),
      equals(expected),
    ),
  );
};

/**
 * «آنالیز روزانه جدیدی برای کد MI «…» ثبت شده باشد» — the daily BOM the visitor just registered
 * (found by the attempted order number) is stored against `standardBom`: the MI code typed was
 * resolved to that standard BOM, whatever digits it was typed with.
 */
export const EnsureBomWasRegisteredFor = (
  standardBom: { id: string; miCode: string },
  orderNumber: string,
): Task =>
  Task.where(
    d`#actor ensures daily BOM "${orderNumber}" was registered for MI code "${standardBom.miCode}"`,
    ViewBomList(),
    Ensure.that(
      StoredValueOfTheBomWith('orderNumber', orderNumber, 'standardBomId'),
      equals(standardBom.id),
    ),
  );

/** One field of the single daily BOM whose `identifiedBy` field equals `identifier`, from the last
 * `ViewBomList()`. Fails if there is not exactly one such daily BOM — no stored value to compare. */
const StoredValueOfTheBomWith = (
  identifiedBy: 'orderNumber' | 'trackingNumber',
  identifier: string,
  field: 'orderNumber' | 'trackingNumber' | 'description' | 'standardBomId',
): QuestionAdapter<string | undefined> =>
  Question.about(
    `the stored ${field} of the daily BOM with ${identifiedBy} "${identifier}"`,
    async (actor) => {
      const matching = (await actor.answer(TheBomList())).filter(
        (bom) => bom[identifiedBy] === identifier,
      );
      if (matching.length !== 1) {
        throw new Error(
          `Expected exactly one daily BOM with ${identifiedBy} "${identifier}", found ${matching.length}.`,
        );
      }
      return matching[0][field];
    },
  );

const CountOfBomsWithOrderNumber = (
  orderNumber: string,
): QuestionAdapter<number> =>
  Question.about(
    `the count of daily BOMs with order number "${orderNumber}"`,
    async (actor) => {
      const boms = await actor.answer(TheBomList());
      return boms.filter((bom) => bom.orderNumber === orderNumber).length;
    },
  );

/**
 * Door-agnostic on purpose, mirroring
 * `screenplay/bom-registration/register-standard-bom.ts#EnsureNewStandardBomWasNotRegistered`:
 * this feature's "آنالیز [روزانه] جدیدی ثبت نشده باشد" steps follow both a UI-driven attempt
 * (missing order/tracking number, invalid material weight) and an API-driven one (access-denied),
 * so rather than reading `LastResponse` — which the UI-driven attempts never populate — this
 * re-queries the system and checks the invariant that matters here: never more than one daily BOM
 * sharing the attempted order number.
 *
 * The re-query is skipped when `LastResponse` already reports an error (> 399): the access-denied
 * rule's API-driven attempt, whose failed response is the proof the re-query would otherwise
 * reconfirm — skipping it also avoids overwriting `LastResponse` with a GET's 200 before the shared
 * "پیغام خطای عدم دسترسی نشان داده شود" step reads the original attempt's 403 off it.
 */
export const EnsureNewBomWasNotRegistered = (): Task => {
  const attempted = theAttempt<NewBomDetails>();
  return Task.where(
    '#actor ensures a new daily BOM was not registered',
    Check.whether(LastResponse.status(), isGreaterThan(399))
      .andIfSo()
      .otherwise(
        ViewBomList(),
        Ensure.that(
          CountOfBomsWithOrderNumber(attempted.orderNumber),
          isLessThan(2),
        ),
      ),
  );
};

/**
 * Opens the "new daily BOM" form for `standardBom`, selects it by MI code (cloning its
 * composition), fills in the order number, tracking number, description (when given) and every
 * cloned material's weight — without submitting yet. The "اما ... را ... میگذارد" steps that
 * follow overwrite one field (or every material's weight) and submit. Mirrors
 * `screenplay/bom-registration/register-standard-bom.ts#EnterNewStandardBomDetails`.
 */
export const EnterNewBomDetails = (
  standardBom: { id: string; miCode: string },
  details: BomFormDetails,
): Task =>
  Task.where(
    '#actor enters new daily BOM details, without submitting yet',
    OpenNewBomForm(),
    FillInTheNewBomForm(standardBom, details),
  );

const SubmitAlreadyOpenBomForm = (): Task =>
  Task.where(
    '#actor submits the already-open daily BOM form',
    Click.on(BomsPage.submitButton()),
    WaitForTheBomFormToBeAnswered(),
  );

/** The "اما شماره سفارش را خالی میگذارد" step. */
export const AttemptToRegisterLeavingOrderNumberEmpty = (): Task =>
  Task.where(
    '#actor attempts to register the daily BOM leaving the order number empty',
    Enter.theValue('').into(BomsPage.orderNumberField()),
    SubmitAlreadyOpenBomForm(),
  );

/** The "اما شماره ردیابی را خالی میگذارد" step. */
export const AttemptToRegisterLeavingTrackingNumberEmpty = (): Task =>
  Task.where(
    '#actor attempts to register the daily BOM leaving the tracking number empty',
    Enter.theValue('').into(BomsPage.trackingNumberField()),
    SubmitAlreadyOpenBomForm(),
  );

/** The "اما وزن هر یک از مواد اولیه ها را خالی میگذارد" step. */
export const AttemptToRegisterLeavingAllMaterialWeightsEmpty = (standardBom: {
  id: string;
  miCode: string;
}): Task =>
  Task.where(
    '#actor attempts to register the daily BOM leaving every material weight empty',
    ForEachClonedMaterialWeightField(
      '#actor clears every cloned material weight',
      standardBom,
      () => '',
    ),
    SubmitAlreadyOpenBomForm(),
  );

/** The "اما وزن هر یک از مواد اولیه ها را صفر میگذارد" step. */
export const AttemptToRegisterWithAllMaterialWeightsZero = (standardBom: {
  id: string;
  miCode: string;
}): Task =>
  Task.where(
    '#actor attempts to register the daily BOM with every material weight zeroed',
    ForEachClonedMaterialWeightField(
      '#actor zeroes every cloned material weight',
      standardBom,
      () => '0',
    ),
    SubmitAlreadyOpenBomForm(),
  );
