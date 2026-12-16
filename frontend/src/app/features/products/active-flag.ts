import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { MatIcon } from '@angular/material/icon';

import { Icon } from '../../ui/icon/icon';

/** Whether the sales unit uses a standard BOM: an icon and the word, never colour alone. */
@Component({
  selector: 'app-active-flag',
  imports: [Icon, MatIcon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<span class="flag" [class.flag--on]="active()"
    ><mat-icon class="icon--small" [appIcon]="active() ? 'check' : 'block'" />{{
      active() ? 'فعال' : 'غیرفعال'
    }}</span
  >`,
  styleUrl: './active-flag.scss',
})
export class ActiveFlag {
  readonly active = input.required<boolean>();
}
