import { defineParameterType } from '@cucumber/cucumber';
import { actorCalled, actorInTheSpotlight } from '@serenity-js/core';

defineParameterType({
  name: 'actor',
  regexp: /[؀-ۿ]+/,
  transformer: (name: string) => actorCalled(name),
});

/**
 * The *name* of an actor, without summoning them.
 *
 * actorCalled() moves the spotlight, so using {actor} for the possessive in
 * "Fateme signs up with Ariana's email" would leave Ariana in the spotlight and the
 * following Then step would read her (empty) last response instead of Fateme's.
 */
defineParameterType({
  name: 'actorName',
  regexp: /[؀-ۿ]+/,
  transformer: (name: string) => name,
  useForSnippets: false,
  preferForRegexpMatch: false,
});

/**
 * Unquoted names that may run to several words and end in a digit — maintenance-management's
 * «انجام تعویض روغن اکسترودر 1 ثبت شده باشد» (an activity, then an equipment) and «سابقه تعمیرات
 * اکسترودر 1 …» (an equipment). Arabic-script words, Latin digits, spaces and ZWNJ; never a quote,
 * which is what keeps a match from swallowing a neighbouring `{string}`. Resolved to a string only:
 * where the activity ends and the equipment begins is decided by the equipment registered in the
 * scenario (`screenplay/maintenance-management/maintenance-records.ts#theMaintenanceTaskNamed`),
 * which a transformer cannot know.
 */
const UNQUOTED_NAME = /[؀-ۿ0-9][؀-ۿ0-9‌ ]*[؀-ۿ0-9]/;

defineParameterType({
  name: 'maintenanceTask',
  regexp: UNQUOTED_NAME,
  transformer: (text: string) => text,
  useForSnippets: false,
});

defineParameterType({
  name: 'equipmentName',
  regexp: UNQUOTED_NAME,
  transformer: (text: string) => text,
  useForSnippets: false,
});

/**
 * A receipt as finance's area 4 names it (receipts-and-credit.feature): a ledger line by its voucher
 * number, «دریافت سند "520"», or a split cheque by its number, «چک "594227"». Resolved to the text
 * only; `screenplay/finance/receipts-and-credit.ts#receiptNamed` reads it.
 */
defineParameterType({
  name: 'receipt',
  regexp: /(?:دریافت سند|چک) "[^"]*"/,
  transformer: (text: string) => text,
  useForSnippets: false,
});

/**
 * An obligation of a pro-forma as area 4 names it: «پیش‌پرداخت», a firm instalment from a
 * conversion «قسط 1 فاکتور 10347» (the invoice number quoted or not), or a forecast «پیش‌بینی قسط
 * 1». Resolved to the text only; `receipts-and-credit.ts#obligationNamed` reads it.
 */
defineParameterType({
  name: 'obligation',
  regexp: /پیش‌پرداخت|پیش‌بینی قسط \d+|قسط \d+ فاکتور "?\d+"?/,
  transformer: (text: string) => text,
  useForSnippets: false,
});

/** A column of the sales cash plan (sales-cash-plan.feature, area 6), as its header reads. */
defineParameterType({
  name: 'planColumn',
  regexp: /وصول‌شده|چک‌های دریافتی|تعهد قطعی|تعهد پیش‌بینی|تخصیص‌نیافته/,
  transformer: (text: string) => text,
  useForSnippets: false,
});

defineParameterType({
  name: 'pronoun',
  regexp: /he|she|they/,
  transformer: () => actorInTheSpotlight(),
  useForSnippets: false,
});
