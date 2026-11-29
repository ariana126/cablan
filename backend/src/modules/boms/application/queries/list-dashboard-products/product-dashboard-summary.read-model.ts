// The daily-BOM dashboard's product-row shape ("داشبورد بررسی روزانه آنالیز
// های روزانه"): one entry per product that has at least one daily BOM in
// the queried range matching the approval filters, with the number of those daily BOMs.
// `lastRegisteredAt` is the newest of those daily BOMs' registration times.
// Sorted by productName asc — the repository enforces that order, so the
// handler does not re-sort on the way out.
export class ProductDashboardSummary {
  constructor(
    public readonly productId: string,
    public readonly productName: string,
    public readonly dailyBomCount: number,
    public readonly lastRegisteredAt: Date,
    /** The product's full code — `null` only before the product tree's carry-over. */
    public readonly productCode: string | null,
  ) {}
}
