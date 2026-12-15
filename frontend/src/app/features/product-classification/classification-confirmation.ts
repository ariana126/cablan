import { Injectable, inject } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { firstValueFrom, Observable } from 'rxjs';

import { unconfirmedChanges } from '../../core/products/classification-change';
import { ProductChangesDialog, ProductChangesDialogData } from './product-changes-dialog';

/** What the API answered once saved, or that the visitor declined and nothing changed. */
export type ConfirmedSave<T> =
  { readonly saved: true; readonly answer: T } | { readonly saved: false };

/**
 * Saves a change of the product classification (issue #149). The API's 409
 * `product-classification-change-unconfirmed` **is** the prompt: it names the products the change
 * alters, «تایید تغییر محصولات» shows them, and «تایید و اعمال» sends the same change again with
 * `confirmed`. Any other refusal is thrown to the caller, which keeps what was entered.
 */
@Injectable({ providedIn: 'root' })
export class ClassificationConfirmation {
  private readonly dialog = inject(MatDialog);

  /**
   * @param send the change, confirmed or not.
   * @param returnFocusTo where focus goes once the confirmation closes — the submit button is
   *   disabled while the save is pending, so it can't take it back.
   */
  async save<T>(
    send: (confirmed: boolean) => Observable<T>,
    returnFocusTo?: HTMLElement | null,
  ): Promise<ConfirmedSave<T>> {
    try {
      return { saved: true, answer: await firstValueFrom(send(false)) };
    } catch (error) {
      const changes = unconfirmedChanges(error);
      if (changes === undefined) {
        throw error;
      }
      const confirmed = await firstValueFrom(
        this.dialog
          .open<ProductChangesDialog, ProductChangesDialogData, boolean>(ProductChangesDialog, {
            data: { changes },
            ...(returnFocusTo ? { restoreFocus: returnFocusTo } : {}),
          })
          .afterClosed(),
      );
      return confirmed === true
        ? { saved: true, answer: await firstValueFrom(send(true)) }
        : { saved: false };
    }
  }
}
