import { matchesSearch } from '../../core/i18n/search-normalizer';
import { AppManufacturingInstruction } from '../../core/manufacturing-instructions/manufacturing-instructions-gateway';

/** An MI code the order dialogs offer: an MI's code and the full name of its product. */
export interface MiCodeOption {
  readonly miCode: string;
  /** `''` when the MI names none. */
  readonly productName: string;
}

/** Every MI as an option, named by its product — an MI without a standard BOM included. */
export function miCodeOptions(
  manufacturingInstructions: readonly AppManufacturingInstruction[],
): MiCodeOption[] {
  return manufacturingInstructions.map(({ miCode, productName }) => ({ miCode, productName }));
}

/** How an option reads: the code first («1001 — کابل 2.5»), the identifier the visitor was given,
 * then the product that tells codes apart. */
export function miCodeOptionLabel(option: MiCodeOption): string {
  return option.productName === '' ? option.miCode : `${option.miCode} — ${option.productName}`;
}

/**
 * What an MI-code autocomplete offers: the options not already chosen, narrowed to those whose code
 * or product name contains what is typed (folded like every search, so «۱۰۰۲» finds «1002»).
 */
export function offeredMiCodes(
  options: readonly MiCodeOption[],
  query: string,
  chosen: readonly string[],
): MiCodeOption[] {
  return options.filter(
    (option) =>
      !chosen.includes(option.miCode) &&
      (matchesSearch(option.miCode, query) || matchesSearch(option.productName, query)),
  );
}
