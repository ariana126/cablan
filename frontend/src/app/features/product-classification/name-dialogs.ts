import { MatDialog } from '@angular/material/dialog';
import { filter, map, Observable } from 'rxjs';

import { ProductAttributesGateway } from '../../core/products/product-attributes-gateway';
import { NameDialog, NameDialogData, NameDialogResult } from './name-dialog';

interface Named {
  readonly id: string;
  readonly name: string;
}

/** Opens the one-field name dialog; emits what the save answered, or completes silent when nothing
 * was saved. */
export function openNameDialog(dialog: MatDialog, data: NameDialogData): Observable<string | void> {
  return dialog
    .open<NameDialog, NameDialogData, NameDialogResult>(NameDialog, { data })
    .afterClosed()
    .pipe(
      filter((result) => result !== undefined),
      map(({ answer }) => answer),
    );
}

/** «مقدار جدید برای …» — asked on the classification page and on a family's, where a value is
 * missed while choosing the allowed ones. Emits the new value's id. */
export function newValueDialog(
  dialog: MatDialog,
  gateway: ProductAttributesGateway,
  attribute: Named,
): Observable<string> {
  return openNameDialog(dialog, {
    heading: `مقدار جدید برای ${attribute.name}`,
    label: 'نام مقدار',
    name: '',
    hint: 'همان‌گونه که در نام محصول می‌آید؛ ارقام همان‌طور که نوشته شوند می‌مانند.',
    save: (name) => gateway.addValue(attribute.id, name),
  }).pipe(map((id) => id ?? ''));
}
