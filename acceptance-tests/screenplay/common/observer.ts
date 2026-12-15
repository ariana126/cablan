import {
  Activity,
  Actor,
  actorCalled,
  actorInTheSpotlight,
} from '@serenity-js/core';
import { Ensure, equals } from '@serenity-js/assertions';
import { GetRequest, LastResponse, Send } from '@serenity-js/rest';
import { LogInAsPersona } from './personas';
import { keepingTheSpotlight } from './spotlight';

/** The actor `readAsTheSystemAdmin` reads through — logged in as یاشار, never in a step. */
const SYSTEM_ADMIN_READER = 'خواننده مدیر سیستم';

/**
 * Reads `resource` as the system admin — for an attempt's *setup*: finding which record the
 * attempt is about, before the actor under test makes it. Doing that lookup as the actor fails
 * the moment their role may not read the list (the maintenance roles get 403 on every BOM, product
 * and material read), and the scenario then breaks in setup instead of judging the refusal.
 *
 * Callable from inside an `Interaction`: it reads through an actor of its own, logged in afresh as
 * یاشار (the clock may have moved), and leaves the spotlight where it was. Not یاشار himself: the
 * read now runs inside registrations too (a product remembering its components, an MI finding its
 * catalog ids), and when یاشار is the one registering, his own last response — the one a
 * following status check judges — must stay the registration's.
 */
export const readAsTheSystemAdmin = <T>(resource: string): Promise<T> =>
  behindTheScenesAsTheSystemAdmin(async (admin) => {
    await admin.attemptsTo(
      Send.a(GetRequest.to(resource)),
      Ensure.that(LastResponse.status(), equals(200)),
    );
    return admin.answer(LastResponse.body<T>());
  });

/**
 * `work` done by that same actor — for the setup an activity needs before its own request, where
 * one read is not enough (a product's family made sure of, `product-classification-records.ts`).
 * `work` must not call `readAsTheSystemAdmin`: it is the same actor, whose last response it reads.
 */
export const behindTheScenesAsTheSystemAdmin = async <T>(
  work: (admin: Actor) => Promise<T>,
): Promise<T> => {
  let answer!: T;
  await keepingTheSpotlight(async () => {
    const admin = actorCalled(SYSTEM_ADMIN_READER);
    await admin.attemptsTo(LogInAsPersona('یاشار'));
    answer = await work(admin);
  });
  return answer;
};

/**
 * Performs `activities` as the system admin, logged in afresh, leaving the spotlight where it was —
 * for a precondition that only needs to be true, or a fact read after an attempt. Doing either as
 * the actor under test would overwrite the last response a following «به او گفته شود …» judges, and
 * a role that may not read the list would fail in the wrong place. Called from a step definition,
 * not from inside an `Interaction` (for that, `readAsTheSystemAdmin`).
 */
export const performAsTheSystemAdmin = (
  ...activities: Activity[]
): Promise<void> =>
  keepingTheSpotlight(() =>
    actorCalled('یاشار').attemptsTo(LogInAsPersona('یاشار'), ...activities),
  );

/** Who reads facts when یاشار is the actor under test — logged in as him, never in a step. */
const SYSTEM_ADMIN_OBSERVER = 'ناظر مدیر سیستم';

/**
 * Performs a fact read as the System Admin — unless یاشار **is** the actor in the spotlight, whose
 * last response a following «به او گفته شود …» / «پیغام خطای …» still has to judge. Reading as him
 * then would overwrite it (issue #101's «مدیر سیستم هم کد MI استفاده شده را از سفارش برنمی دارد»),
 * so an actor of its own reads instead, logged in with his account. Not another persona: one no
 * step has logged in is provisioned through یاشار (`personas.ts#ProvisionPersonaIfNeeded`), which
 * would overwrite that very response — and product-classification.feature logs nobody in up front.
 */
export const performAsAnObserverOtherThanTheActor = (
  ...activities: Activity[]
): Promise<void> => {
  let acting: string | undefined;
  try {
    acting = actorInTheSpotlight().name;
  } catch {
    acting = undefined;
  }
  return acting === 'یاشار'
    ? keepingTheSpotlight(() =>
        actorCalled(SYSTEM_ADMIN_OBSERVER).attemptsTo(
          LogInAsPersona('یاشار'),
          ...activities,
        ),
      )
    : performAsTheSystemAdmin(...activities);
};
