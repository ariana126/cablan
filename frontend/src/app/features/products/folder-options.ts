import { AppProductFolder } from '../../core/products/product-folders-gateway';
import { SearchableSelectOption } from '../../ui/searchable-select/searchable-select';

/** A code is one segment of a full code, so it never holds the «/» that joins them. */
export const CODE_WITHOUT_SLASH = /^[^/]*$/;

/**
 * The picker value standing for the root of the product tree. `app-searchable-select` keeps `''`
 * for "nothing chosen", so the root needs a value of its own to be a choice; folder ids are UUIDs,
 * so it can never collide with one.
 */
export const ROOT_FOLDER = 'root';

/**
 * What a folder picker («پوشه», «مقصد») offers: «ریشه», then every folder named by its full name —
 * the words a person knows it by — and findable by its full code too. `excluded` drops folders a
 * choice cannot be (the folder being moved and those below it).
 */
export function folderOptions(
  folders: readonly AppProductFolder[],
  excluded: ReadonlySet<string> = new Set(),
): SearchableSelectOption[] {
  return [
    { value: ROOT_FOLDER, label: 'ریشه' },
    ...folders
      .filter((folder) => !excluded.has(folder.id))
      .sort((a, b) => a.fullName.localeCompare(b.fullName, 'fa'))
      .map((folder) => ({
        value: folder.id,
        label: folder.fullName,
        searchTerms: [folder.fullCode],
      })),
  ];
}

/** The folder id a picker value names — `null` for the root, an emptied picker included. */
export function folderIdOf(value: string): string | null {
  return value === ROOT_FOLDER || value === '' ? null : value;
}

/** The picker value for a folder id — the root for `null`. */
export function folderValueOf(folderId: string | null): string {
  return folderId ?? ROOT_FOLDER;
}
