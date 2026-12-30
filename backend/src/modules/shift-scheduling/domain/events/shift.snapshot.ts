/** A shift as plain data. */
export interface ShiftSnapshot {
  /** A preset's Persian word («صبح») or the custom name. */
  readonly name: string;
  /** `HH:mm` on the Tehran clock. */
  readonly from: string;
  readonly to: string;
}
