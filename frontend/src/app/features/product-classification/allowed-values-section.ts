import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  output,
  signal,
} from '@angular/core';
import { MatButton } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatFormField, MatLabel } from '@angular/material/form-field';
import { MatIcon } from '@angular/material/icon';
import { MatOption, MatSelect } from '@angular/material/select';

import { AllowedValueDto } from '../../api/model';
import {
  AppProductAttribute,
  ProductAttributesGateway,
} from '../../core/products/product-attributes-gateway';
import {
  AllowedValuesChange,
  AppAllowedValue,
  AppProductFamily,
  ProductFamiliesGateway,
} from '../../core/products/product-families-gateway';
import {
  branchesOf,
  FamilyBranch,
  listOf,
  ownBranchesOf,
  valueCoverage,
} from '../../core/products/product-family-rules';
import { DataSheet } from '../../ui/data-sheet/data-sheet';
import { ErrorBanner } from '../../ui/error-banner/error-banner';
import { Icon } from '../../ui/icon/icon';
import { TableSearch } from '../../ui/table-search/table-search';
import { AllowedValueList } from './allowed-value-list';
import { ClassificationConfirmation } from './classification-confirmation';
import { newValueDialog } from './name-dialogs';
import { classificationErrorMessage } from './server-errors';

/** «همه شاخه‌ها»: the list every branch without one of its own follows. */
const ALL_BRANCHES: FamilyBranch = { valueIds: [], label: 'همه شاخه‌ها' };

const branchKey = ({ valueIds }: FamilyBranch): string => valueIds.join('/');

const toAllowed = (values: readonly AppAllowedValue[]): AllowedValueDto[] =>
  values.map(({ valueId, showInName }) => ({ valueId, showInName }));

/** A list as one string, whatever its order, to tell whether it was changed. */
const fingerprint = (values: readonly AllowedValueDto[]): string =>
  values
    .map(({ valueId, showInName }) => `${valueId}:${showInName}`)
    .sort()
    .join();

interface Draft {
  readonly attributeId: string;
  readonly branch: FamilyBranch;
  readonly values: readonly AllowedValueDto[];
}

/**
 * «مقادیر مجاز»: which values a family allows for an attribute — in all branches, or in one, which
 * then has a list of its own in the general one's place. It says which attributes still leave a
 * branch without a value, which branches have their own list, and lets one be dropped.
 *
 * What was ticked is kept per list until it is saved: looking at another attribute or branch, or a
 * save refused or declined, loses nothing.
 */
@Component({
  selector: 'app-allowed-values-section',
  imports: [
    AllowedValueList,
    DataSheet,
    ErrorBanner,
    Icon,
    MatButton,
    MatFormField,
    MatIcon,
    MatLabel,
    MatOption,
    MatSelect,
    TableSearch,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-data-sheet heading="مقادیر مجاز">
      <div class="sheet-content">
        @if (gaps().length > 0) {
          <div class="dialog-notice">
            <mat-icon appIcon="alert" />
            <div class="gaps">
              <p class="gaps__text">
                تا این مقادیر تعیین نشود، در این شاخه‌ها نمی‌توان محصولی ثبت کرد:
              </p>
              <ul class="gaps__list">
                @for (gap of gaps(); track gap.attribute.id) {
                  <li>
                    <span
                      >«{{ gap.attribute.name }}»:
                      {{
                        gap.branch === null
                          ? 'بدون مقدار مجاز'
                          : 'بدون مقدار مجاز در شاخه ' + gap.branch.label
                      }}</span
                    >
                    <button
                      matButton="outlined"
                      class="button--small"
                      type="button"
                      (click)="show(gap.attribute.id, gap.branch ?? allBranches)"
                    >
                      <mat-icon appIcon="edit" />تعیین مقادیر {{ gap.attribute.name }}
                    </button>
                  </li>
                }
              </ul>
            </div>
          </div>
        }

        <div class="selects">
          <mat-form-field appearance="outline" subscriptSizing="dynamic">
            <mat-label>ویژگی</mat-label>
            <mat-select [value]="attributeId()" (valueChange)="show($event, allBranches)">
              @for (attribute of family().attributes; track attribute.id) {
                <mat-option [value]="attribute.id">{{ attribute.name }}</mat-option>
              }
            </mat-select>
          </mat-form-field>
          <mat-form-field appearance="outline" subscriptSizing="dynamic">
            <mat-label>شاخه</mat-label>
            <mat-select [value]="key()" (valueChange)="onBranchChange($event)">
              @for (option of branchOptions(); track option.key) {
                <mat-option [value]="option.key">{{ option.label }}</mat-option>
              }
            </mat-select>
          </mat-form-field>
        </div>
        @if (searchable()) {
          <div class="stack stack--hair">
            <app-table-search label="جستجوی شاخه" type="text" [(value)]="branchSearch" />
            <p class="note">
              شاخه‌ها زیادند و همه در فهرست بالا نیستند؛ با نوشتن بخشی از مقادیر، شاخه را پیدا کنید.
            </p>
          </div>
        }

        @if (inherited()) {
          <p class="note">
            این شاخه فهرست جداگانه‌ای ندارد و از «همه شاخه‌ها» پیروی می‌کند. با تغییر و ذخیرهٔ
            مقادیر، فهرست جداگانه‌ای برای آن ساخته می‌شود.
          </p>
        }
        @if (error()) {
          <app-error-banner [message]="error()" />
        }

        @if (values().length === 0) {
          <p class="note">برای این ویژگی هنوز مقداری تعریف نشده است.</p>
        } @else {
          <app-allowed-value-list
            [values]="values()"
            [allowed]="shown()"
            (allowedChange)="onDraft($event)"
          />
        }

        <div class="save">
          <span class="save__state" role="status">{{ unsavedText() }}</span>
          <button matButton type="button" (click)="addValue()">
            <mat-icon appIcon="add" />مقدار جدید برای {{ attributeName() }}
          </button>
          <button
            matButton="filled"
            type="button"
            disabledInteractive
            [disabled]="saving() || !changed()"
            (click)="save($event)"
          >
            <mat-icon appIcon="save" />ذخیره مقادیر
          </button>
        </div>

        @if (ownBranches().length > 0) {
          <section class="own" aria-labelledby="own-branches-heading">
            <h3 id="own-branches-heading" class="own__heading">
              شاخه‌های دارای فهرست جداگانه برای «{{ attributeName() }}»
            </h3>
            <ul class="own__list">
              @for (own of ownBranches(); track own.key) {
                <li class="own__row">
                  <span class="own__name">{{ own.branch.label }}</span>
                  <button
                    matButton
                    class="button--small"
                    type="button"
                    [attr.aria-label]="'نمایش مقادیر شاخه ' + own.branch.label"
                    (click)="show(attributeId(), own.branch)"
                  >
                    <mat-icon appIcon="details" />نمایش
                  </button>
                  <button
                    matButton
                    class="button--small"
                    type="button"
                    disabledInteractive
                    [disabled]="saving()"
                    [attr.aria-label]="'پیروی شاخه ' + own.branch.label + ' از فهرست همه شاخه‌ها'"
                    (click)="drop(own.branch, $event)"
                  >
                    <mat-icon appIcon="undo" />پیروی از همه شاخه‌ها
                  </button>
                </li>
              }
            </ul>
          </section>
        }
      </div>
    </app-data-sheet>
  `,
  styleUrls: ['./section.scss', './allowed-values-section.scss'],
})
export class AllowedValuesSection {
  private readonly families = inject(ProductFamiliesGateway);
  private readonly attributesGateway = inject(ProductAttributesGateway);
  private readonly confirmation = inject(ClassificationConfirmation);
  private readonly dialog = inject(MatDialog);

  readonly family = input.required<AppProductFamily>();
  /** Every attribute there is, with its values. */
  readonly attributes = input.required<readonly AppProductAttribute[]>();
  /** A list was saved, or a value added: what the page shows is out of date. */
  readonly saved = output<void>();

  protected readonly allBranches = ALL_BRANCHES;

  /** The attribute looked at: the first one, until chosen or once it left the family. */
  protected readonly attributeId = linkedSignal<readonly { readonly id: string }[], string>({
    source: () => this.family().attributes,
    computation: (attributes, previous) =>
      attributes.some(({ id }) => id === previous?.value)
        ? previous!.value
        : (attributes[0]?.id ?? ''),
  });
  /** The attributes up to this one, which is what a branch runs through. */
  private readonly branchLevels = computed(() => {
    const ids = this.family().attributes.map(({ id }) => id);
    return ids.slice(0, ids.indexOf(this.attributeId()) + 1).join('/');
  });
  /** The branch looked at — all of them again once its levels change. */
  private readonly branch = linkedSignal<string, FamilyBranch>({
    source: this.branchLevels,
    computation: () => ALL_BRANCHES,
  });

  protected readonly key = computed(() => branchKey(this.branch()));
  protected readonly branchSearch = signal('');
  protected readonly saving = signal(false);
  protected readonly error = signal('');

  private readonly treeOrder = computed(() =>
    this.family()
      .attributes.map(({ id }) => id)
      .join('/'),
  );
  /** What was changed and not saved, by list — until the family's attributes or their order change,
   * when a branch is no longer the one it was. */
  private readonly drafts = linkedSignal<string, ReadonlyMap<string, Draft>>({
    source: this.treeOrder,
    computation: () => new Map(),
  });
  private readonly draftKey = computed(() => `${this.attributeId()}|${this.key()}`);

  private readonly attribute = computed(() =>
    this.attributes().find(({ id }) => id === this.attributeId()),
  );
  protected readonly attributeName = computed(
    () => this.family().attributes.find(({ id }) => id === this.attributeId())?.name ?? '',
  );
  protected readonly values = computed(() => this.attribute()?.values ?? []);

  /** Whether the branch follows the list of all branches. */
  protected readonly inherited = computed(
    () => this.key() !== '' && this.savedList(this.attributeId(), this.branch()) === undefined,
  );

  protected readonly shown = computed(
    () =>
      this.drafts().get(this.draftKey())?.values ??
      this.effective(this.attributeId(), this.branch()),
  );

  protected readonly changed = computed(() =>
    this.isChanged(this.attributeId(), this.branch(), this.shown()),
  );

  protected readonly unsavedText = computed(() => {
    const others = [...this.drafts().entries()]
      .filter(
        ([key, draft]) =>
          key !== this.draftKey() && this.isChanged(draft.attributeId, draft.branch, draft.values),
      )
      .map(([, { attributeId, branch }]) => {
        const name = this.family().attributes.find(({ id }) => id === attributeId)?.name;
        return `«${name}» (${branch.label})`;
      });
    return [
      ...(this.changed() ? ['تغییرات ذخیره نشده'] : []),
      ...(others.length > 0 ? [`ذخیره نشده: ${others.join('، ')}`] : []),
    ].join(' — ');
  });

  private readonly found = computed(() =>
    branchesOf(this.family(), this.attributeId(), { search: this.branchSearch() }),
  );
  protected readonly searchable = computed(
    () => branchesOf(this.family(), this.attributeId()).more || this.branchSearch() !== '',
  );
  /** «همه شاخه‌ها», the branch looked at, and the branches found. */
  protected readonly branchOptions = computed(() => {
    const found = this.found().branches;
    const chosen = this.branch();
    const missing = !found.some((branch) => branchKey(branch) === branchKey(chosen));
    return [ALL_BRANCHES, ...(chosen !== ALL_BRANCHES && missing ? [chosen] : []), ...found].map(
      (branch) => ({ branch, key: branchKey(branch), label: branch.label }),
    );
  });

  protected readonly ownBranches = computed(() =>
    ownBranchesOf(this.family(), this.attributeId()).map((branch) => ({
      branch,
      key: branchKey(branch),
    })),
  );

  /** The attributes that leave some branch, or every one (`null`), without a value to choose. */
  protected readonly gaps = computed(() =>
    this.family().attributes.flatMap((attribute) => {
      const coverage = valueCoverage(this.family(), attribute.id);
      return coverage.kind === 'complete'
        ? []
        : [{ attribute, branch: coverage.kind === 'partial' ? coverage.missingIn : null }];
    }),
  );

  protected show(attributeId: string, branch: FamilyBranch): void {
    if (attributeId !== this.attributeId()) {
      this.attributeId.set(attributeId);
      this.branchSearch.set('');
    }
    this.branch.set(branch);
    this.error.set('');
  }

  protected onBranchChange(key: string): void {
    const option = this.branchOptions().find((candidate) => candidate.key === key);
    this.show(this.attributeId(), option?.branch ?? ALL_BRANCHES);
  }

  protected onDraft(values: readonly AllowedValueDto[]): void {
    const draft: Draft = { attributeId: this.attributeId(), branch: this.branch(), values };
    this.drafts.update((drafts) => new Map(drafts).set(this.draftKey(), draft));
  }

  protected async save(event: Event): Promise<void> {
    // The button stays focusable while it has nothing to save, so it can still be pressed.
    if (!this.changed()) {
      return;
    }
    await this.send(
      { ...this.target(this.branch()), values: this.shown().map((value) => ({ ...value })) },
      this.draftKey(),
      event,
    );
  }

  /** Drops a branch's own list, so it follows the one of all branches again. */
  protected drop(branch: FamilyBranch, event: Event): Promise<void> {
    return this.send(
      { ...this.target(branch), values: null },
      `${this.attributeId()}|${branchKey(branch)}`,
      event,
    );
  }

  /** A value the attribute does not have yet, ticked in the list looked at once it is added. */
  protected addValue(): void {
    const attribute = { id: this.attributeId(), name: this.attributeName() };
    newValueDialog(this.dialog, this.attributesGateway, attribute).subscribe((valueId) => {
      this.onDraft([...this.shown(), { valueId, showInName: true }]);
      this.saved.emit();
    });
  }

  private target(branch: FamilyBranch): Pick<AllowedValuesChange, 'attributeId' | 'branch'> {
    return {
      attributeId: this.attributeId(),
      branch: branch.valueIds.length === 0 ? null : [...branch.valueIds],
    };
  }

  private async send(change: AllowedValuesChange, draftKey: string, event: Event): Promise<void> {
    if (this.saving()) {
      return;
    }
    const returnFocusTo = event.currentTarget as HTMLElement;
    this.saving.set(true);
    this.error.set('');
    try {
      const result = await this.confirmation.save(
        (confirmed) => this.families.setAllowedValues(this.family().id, change, confirmed),
        returnFocusTo,
      );
      if (result.saved) {
        this.drafts.update((drafts) => {
          const left = new Map(drafts);
          left.delete(draftKey);
          return left;
        });
        this.saved.emit();
      }
    } catch (error) {
      this.error.set(classificationErrorMessage(error));
    } finally {
      this.saving.set(false);
    }
  }

  private savedList(
    attributeId: string,
    { valueIds }: FamilyBranch,
  ): readonly AppAllowedValue[] | undefined {
    return listOf(this.family(), attributeId, valueIds.length === 0 ? null : valueIds);
  }

  /** The list in force: the branch's own, or the general one it follows. */
  private effective(attributeId: string, branch: FamilyBranch): AllowedValueDto[] {
    return toAllowed(
      this.savedList(attributeId, branch) ?? this.savedList(attributeId, ALL_BRANCHES) ?? [],
    );
  }

  private isChanged(
    attributeId: string,
    branch: FamilyBranch,
    values: readonly AllowedValueDto[],
  ): boolean {
    return fingerprint(values) !== fingerprint(this.effective(attributeId, branch));
  }
}
