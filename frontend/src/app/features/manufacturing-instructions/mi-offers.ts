import { MatDialog } from '@angular/material/dialog';
import { map, Observable, of, switchMap } from 'rxjs';

import { AppManufacturingInstruction } from '../../core/manufacturing-instructions/manufacturing-instructions-gateway';
import { OfferDialog, OfferDialogData } from '../../ui/offer-dialog/offer-dialog';
import { StandardBomFormDialog } from '../standard-boms/standard-bom-form-dialog';
import { MiFormDialog, MiFormDialogData, MiFormDialogResult } from './mi-form-dialog';

export const STANDARD_BOM_OFFER: OfferDialogData = {
  question:
    'روش تولید با موفقیت ثبت شد. آیا می‌خواهید برای این روش تولید آنالیز استاندارد تعریف کنید؟',
  acceptLabel: 'بله، تعریف آنالیز استاندارد',
};

export const MI_OFFER: OfferDialogData = {
  question: 'محصول با موفقیت ثبت شد. آیا می‌خواهید برای این محصول روش تولید تعریف کنید؟',
  acceptLabel: 'بله، افزودن روش تولید (MI)',
};

/** Whether the visitor accepted `offer` («بله، …»); «خیر», Escape and the backdrop all decline. */
export function askOffer(dialog: MatDialog, offer: OfferDialogData): Observable<boolean> {
  return dialog
    .open<OfferDialog, OfferDialogData, boolean>(OfferDialog, { data: offer })
    .afterClosed()
    .pipe(map((accepted) => accepted === true));
}

/** Right after an MI is registered: define its standard BOM now, the MI fixed in the form. */
export function offerStandardBom(
  dialog: MatDialog,
  mi: AppManufacturingInstruction,
): Observable<boolean> {
  return askOffer(dialog, STANDARD_BOM_OFFER).pipe(
    switchMap((accepted) =>
      accepted
        ? dialog
            .open(StandardBomFormDialog, {
              data: { mode: 'create', mis: [mi], lockedMiId: mi.id },
            })
            .afterClosed()
            .pipe(map((saved) => saved === true))
        : of(false),
    ),
  );
}

/**
 * Registers an MI through `MiFormDialog` (create mode) and, once registered, offers its standard BOM
 * when `offerStandardBoms` — the MI page's «افزودن روش تولید (MI)» and the products page's offer share it.
 * Answers the registered MI, or nothing when cancelled; `onStandardBomSaved` says when the offer that
 * follows ended in a standard BOM, for a page that shows them too.
 */
export function registerMi(
  dialog: MatDialog,
  data: MiFormDialogData,
  offerStandardBoms: boolean,
  restoreFocus?: HTMLElement,
  onStandardBomSaved?: () => void,
): Observable<AppManufacturingInstruction | undefined> {
  return dialog
    .open<MiFormDialog, MiFormDialogData, MiFormDialogResult>(MiFormDialog, {
      data,
      ...(restoreFocus ? { restoreFocus } : {}),
    })
    .afterClosed()
    .pipe(
      map((result) => (typeof result === 'object' ? result : undefined)),
      switchMap((registered) => {
        if (registered === undefined) {
          return of(undefined);
        }
        if (offerStandardBoms) {
          // The list re-reads at once; the offer follows on its own.
          offerStandardBom(dialog, registered).subscribe((saved) => {
            if (saved) {
              onStandardBomSaved?.();
            }
          });
        }
        return of(registered);
      }),
    );
}
