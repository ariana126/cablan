/** What the user was shown an ending would do (area 7b); an absent amount is 0. */
interface ExpectedAmounts {
  readonly expectedToCredit?: number;
  readonly expectedReleased?: number;
}

/** Validates an expected amount unless it is absent: a null is refused. */
export function whenSent(
  field: keyof ExpectedAmounts,
): (dto: ExpectedAmounts) => boolean {
  return (dto) => dto[field] !== undefined;
}

export function expectedAmountProperty(shown: 'toCredit' | 'released') {
  return {
    type: 'integer',
    default: 0,
    minimum: 0,
    description: `In Rial: the ending’s \`${shown}\` the user saw; another one now is 409 proforma-ending-changed`,
    example: 0,
  } as const;
}

export function expectedEndingOf(dto: ExpectedAmounts): {
  toCredit: bigint;
  released: bigint;
} {
  return {
    toCredit: BigInt(dto.expectedToCredit ?? 0),
    released: BigInt(dto.expectedReleased ?? 0),
  };
}
