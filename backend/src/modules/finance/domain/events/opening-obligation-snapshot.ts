/** An opening obligation as an event carries it: its amount decimal Rial text, its due date ISO `YYYY-MM-DD`. */
export interface OpeningObligationSnapshot {
  readonly id: string;
  readonly amount: string;
  readonly dueDate: string;
}
