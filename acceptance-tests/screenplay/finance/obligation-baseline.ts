import { GetRequest, LastResponse, Send } from '@serenity-js/rest';
import { behindTheScenesAsTheSystemAdmin } from '../common/observer';

/**
 * The obligations a pro-forma had just before a finance «تلاش …» (area 1's moves, area 2's writes,
 * area 3's conversions and undos), so «تعهدات پیش‌فاکتور … تغییری نکرده باشد» has something to
 * compare with. Keyed by the pro-forma's reference; reset before every scenario
 * (`forgetTheNotedObligations`).
 */
const noted = new Map<string, unknown[]>();

export const forgetTheNotedObligations = (): void => {
  noted.clear();
};

/**
 * Notes the pro-forma's obligations as `GET finance/proformas/:reference` answers them now, read
 * behind the scenes (so the actor's last response is untouched). A pro-forma that can't be read (out
 * of finance's sight: 404) has nothing to note.
 */
export const noteTheObligationsBeforeTheAttempt = (
  reference: string,
): Promise<void> =>
  behindTheScenesAsTheSystemAdmin(async (admin) => {
    await admin.attemptsTo(
      Send.a(
        GetRequest.to(`finance/proformas/${encodeURIComponent(reference)}`),
      ),
    );
    if ((await admin.answer(LastResponse.status())) !== 200) {
      return;
    }
    const { obligations } = await admin.answer(
      LastResponse.body<{ obligations: unknown[] }>(),
    );
    noted.set(reference, obligations);
  });

export const theObligationsNotedFor = (reference: string): unknown[] => {
  const obligations = noted.get(reference);
  if (obligations === undefined) {
    throw new Error(
      `No «تلاش …» of this scenario noted the obligations of pro-forma ${reference} first.`,
    );
  }
  return obligations;
};
