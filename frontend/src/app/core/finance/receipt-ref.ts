import { ReceiptRefView } from '../../api/model';

/**
 * A receipt as finance area 4 names it wherever it is referred to — a settlement, a history entry, a
 * pro-forma's obligation: its opaque key, the label the server builds («چک 594227», «دریافت سند
 * 520», «دریافت سند 520 (2)», or «دریافت <reference>» once Nosa no longer holds it), Nosa's
 * description and whether Nosa still holds it.
 */
export interface AppReceiptRef {
  /** Nosa's key — opaque, never parsed. */
  readonly reference: string;
  readonly label: string;
  readonly description: string | null;
  readonly inNosa: boolean;
}

export function toAppReceiptRef(
  view: Partial<ReceiptRefView> | null | undefined,
): AppReceiptRef | null {
  if (!view) {
    return null;
  }
  return {
    reference: view.reference ?? '',
    label: view.label ?? '',
    description: view.description ?? null,
    inNosa: view.inNosa ?? true,
  };
}
