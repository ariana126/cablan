/** When one standard BOM of an MI was registered. */
export interface StandardBomRegistrationEntry {
  readonly standardBomId: string;
  readonly registeredAt: Date;
  /** The registration's place in the order of every registration — the tie-break. */
  readonly sequence: number;
}

/**
 * The rule for which standard BOM of an MI is current («جاری»), never its
 * sales flag «فعال» (ADR 0011): the most recently registered one still in
 * existence — by registration instant, then by registration sequence, so two
 * registered in the same instant still leave exactly one current. Deleting
 * the current one makes the next newest current. The repositories apply the
 * same order in SQL (`created_at DESC, registration_sequence DESC`).
 */
export class StandardBomRegistrationOrder {
  private constructor() {}

  static newestFirst<Entry extends StandardBomRegistrationEntry>(
    entries: readonly Entry[],
  ): Entry[] {
    return entries.toSorted(
      (a, b) =>
        b.registeredAt.getTime() - a.registeredAt.getTime() ||
        b.sequence - a.sequence,
    );
  }

  static currentOf(
    entries: readonly StandardBomRegistrationEntry[],
  ): string | null {
    return (
      StandardBomRegistrationOrder.newestFirst(entries)[0]?.standardBomId ??
      null
    );
  }
}
