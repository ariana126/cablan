import { RecordDependent } from '@framework/application';

/**
 * The records using an MI (issue #147), per kind — `standard-bom` (named by
 * the MI code), `order` and `daily-bom` (by order number) — counted and
 * named exactly as the 409 `record-has-dependents` lists them; empty when
 * nothing uses it. What the correction confirmation tells the System Admin
 * before he confirms.
 */
export class ManufacturingInstructionDependents {
  constructor(public readonly dependents: readonly RecordDependent[]) {}
}
