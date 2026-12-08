import { RecordDependents } from '../../core/http/record-has-dependents';
import { formatPersianNumber } from '../../core/i18n/persian-numerals';

/** «۱ سفارش «ORD-5001»، «ORD-5002»» — a count of a kind, and its order numbers when it names them. */
function part(label: string, count: number, names: readonly string[] = []): string {
  const counted = `${formatPersianNumber(count)} ${label}`;
  return names.length > 0 ? `${counted} ${names.map((name) => `«${name}»`).join('، ')}` : counted;
}

/** «الف»، «ب» و «ج» — the last joined by « و ». */
function joined(parts: readonly string[]): string {
  return parts.length <= 1
    ? (parts[0] ?? '')
    : `${parts.slice(0, -1).join('، ')} و ${parts[parts.length - 1]}`;
}

/**
 * What the System Admin's correction of an MI in use will touch, said before it is confirmed (issue
 * #147, the plan's pinned sentence): «این اصلاح روی ۱ آنالیز استاندارد، ۱ سفارش «ORD-5001» و ۲ آنالیز
 * روزانه «ORD-5002»، «ORD-5003» اثر می‌گذارد.» Built from `GET …/dependents`.
 *
 * Standard BOMs by count only (they share the MI's code, so their names say nothing); orders and
 * daily BOMs by count and order number. Every daily BOM belongs to an order of the same number
 * (issue #101), so an order a listed daily BOM already names is left out of the orders part — the
 * API itself lists every order. A kind with nothing left is left out; any other kind is ignored.
 */
export function correctionImpactSentence(dependents: readonly RecordDependents[]): string {
  const of = (kind: RecordDependents['kind']) => dependents.find((entry) => entry.kind === kind);

  const standardBoms = of('standard-bom');
  const dailyBoms = of('daily-bom');
  const orders = of('order');
  const dailyBomNames = new Set(dailyBoms?.names ?? []);
  const ordersNamed = (orders?.names ?? []).filter((name) => !dailyBomNames.has(name));
  const ordersLeftOut = (orders?.names.length ?? 0) - ordersNamed.length;

  const parts = [
    ...(standardBoms && standardBoms.count > 0
      ? [part('آنالیز استاندارد', standardBoms.count)]
      : []),
    ...(orders && orders.count - ordersLeftOut > 0
      ? [part('سفارش', orders.count - ordersLeftOut, ordersNamed)]
      : []),
    ...(dailyBoms && dailyBoms.count > 0
      ? [part('آنالیز روزانه', dailyBoms.count, dailyBoms.names)]
      : []),
  ];

  return parts.length === 0
    ? 'این اصلاح روی سابقهٔ دیگری اثر نمی‌گذارد.'
    : `این اصلاح روی ${joined(parts)} اثر می‌گذارد.`;
}
