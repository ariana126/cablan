/** Another pro-forma as an event carries it: its reference, and its number as it stood (`null` when the sales data no longer holds it). */
export interface ProformaSnapshot {
  readonly reference: string;
  readonly number: string | null;
}
