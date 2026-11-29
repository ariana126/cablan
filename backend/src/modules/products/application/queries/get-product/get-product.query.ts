import { Identity } from '@framework/domain';

export class GetProductQuery {
  constructor(
    public readonly productId: Identity,
    /**
     * Read to copy it into a snapshot (a standard BOM's): the product's row
     * is held against an edit until the caller's unit of work ends, so no
     * edit can land between this read and the copy's commit. Run it inside
     * one.
     */
    public readonly forSnapshot: boolean = false,
  ) {}
}
