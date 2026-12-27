/** Trimmed; blank, `NULL` or not read (the list's row) is `null`. */
export function textOrNull(value: string | null | undefined): string | null {
  const trimmed = value?.trim() ?? '';
  return trimmed === '' ? null : trimmed;
}
