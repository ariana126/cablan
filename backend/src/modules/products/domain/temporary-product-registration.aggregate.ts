import { AggregateRoot, Identity } from '@framework/domain';

import { TemporaryProductRegistrationDisabled } from './events/temporary-product-registration-disabled.event';
import { TemporaryProductRegistrationEnabled } from './events/temporary-product-registration-enabled.event';
import { TemporaryProductRegistrationOff } from './exceptions/temporary-product-registration-off.exception';
import { TreeNodeCode } from './value/tree-node-code.vo';

/**
 * Whether products can be registered by their full name alone, without a
 * family (issue #152), and the last `TMP-<n>` number given to one. There is
 * one for the whole system, off until the System Admin switches it on.
 *
 * It remembers the last number because the product having it may be deleted
 * or given another code, and a number is never given again.
 */
export class TemporaryProductRegistration extends AggregateRoot {
  /** The one there is. */
  static readonly ID = 'temporary-product-registration';

  private constructor(
    private _enabled: boolean,
    private _lastNumber: number,
  ) {
    super(Identity.fromString(TemporaryProductRegistration.ID));
  }

  /** Before anyone switched it: off, no number issued. */
  static initial(): TemporaryProductRegistration {
    return new TemporaryProductRegistration(false, 0);
  }

  /** Rehydrates it from storage; records no event. */
  static fromPersistence(
    enabled: boolean,
    lastNumber: number,
  ): TemporaryProductRegistration {
    return new TemporaryProductRegistration(enabled, lastNumber);
  }

  /** Records nothing when it is on already. */
  public enable(): void {
    if (this._enabled) {
      return;
    }
    this._enabled = true;
    this.recordThat(
      new TemporaryProductRegistrationEnabled(this.id.asString()),
    );
  }

  /** Records nothing when it is off already. */
  public disable(): void {
    if (!this._enabled) {
      return;
    }
    this._enabled = false;
    this.recordThat(
      new TemporaryProductRegistrationDisabled(this.id.asString()),
    );
  }

  public assertEnabled(): void {
    if (!this._enabled) {
      throw TemporaryProductRegistrationOff.create();
    }
  }

  /**
   * The next code, `highestHeld` being the highest number a product or folder
   * has now: one above that and above every number issued before. Remembered
   * as issued; `TemporaryProductRegistrationOff` while it is off.
   */
  public issueCode(highestHeld: number): TreeNodeCode {
    this.assertEnabled();
    this._lastNumber = Math.max(highestHeld, this._lastNumber) + 1;
    return TreeNodeCode.temporary(this._lastNumber);
  }

  public isEnabled(): boolean {
    return this._enabled;
  }

  /** The last number issued, 0 for none. */
  public lastNumber(): number {
    return this._lastNumber;
  }
}
