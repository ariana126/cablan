/**
 * Whether the scenario watches pro-forma moves in the audit log. «{persona} پیش‌فاکتور … را با تاریخ
 * تأیید … تأیید کرده باشد» is said by proforma-status.feature's history rule and by
 * viewing-audit-log.feature's pro-forma rule alike; in the second, the move is a precondition of an
 * audit-log read, so it waits until its entry is in the log (projection is fire-and-forget) and makes
 * sure nothing else of that minute sorts beside it. Each feature's opening step sets it explicitly:
 * the finance background («پیش‌فاکتورهای زیر در نوسا ثبت شده باشند») `unwatched`, the audit rule's
 * «اینکه پیش‌فاکتور سری … در نوسا ثبت شده باشد» `watched`.
 */
export type ProformaAuditWatch = 'watched' | 'unwatched';

let watch: ProformaAuditWatch = 'unwatched';

export const proformaMovesAre = (value: ProformaAuditWatch): void => {
  watch = value;
};

export const proformaMovesAreWatchedInTheAuditLog = (): boolean =>
  watch === 'watched';
