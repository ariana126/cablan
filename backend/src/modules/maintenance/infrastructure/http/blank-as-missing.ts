/** An empty or `null` value is no filter, as an absent one. */
export function blankAsMissing({ value }: { value: unknown }): unknown {
  return value === '' || value === null ? undefined : value;
}
