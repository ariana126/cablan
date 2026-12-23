import { Entity, Identity } from '@framework/domain';

import { ProformaActor } from './proforma-move';

/** «جایگزین» or «الحاقیه» (area 7b, design §5.4), stored and carried as these exact strings. */
export const LINK_KINDS = ['replacement', 'add-on'] as const;
export type LinkKind = (typeof LINK_KINDS)[number];

/** Who removed a link, when, why, and by which write of the record. */
export interface ProformaLinkRemoval {
  readonly by: ProformaActor;
  readonly at: Date;
  readonly reason: string;
  /** The record's version the removal produced. */
  readonly version: number;
}

/** What a link records when it is made. */
export interface ProformaLinkFields {
  readonly kind: LinkKind;
  /** The old pro-forma's: replaced, or added to. */
  readonly targetReference: string;
  /** A replacement always has one; an add-on may have none. */
  readonly reason: string | null;
  readonly by: ProformaActor;
  readonly at: Date;
}

/** A link as everything outside its record reads and stores it: a frozen copy. */
export interface ProformaLinkView extends ProformaLinkFields {
  readonly id: string;
  /** `null` while in force. */
  readonly removal: ProformaLinkRemoval | null;
}

/**
 * That a new pro-forma replaces, or adds to, an old one (area 7b, design
 * §5.4) — a local entity of the new one's record. Never deleted: a removal
 * marks it and keeps it, and the pair may be linked again by a new one.
 */
export class ProformaLink extends Entity {
  private constructor(
    id: Identity,
    private readonly fields: ProformaLinkFields,
    private removed: ProformaLinkRemoval | null,
  ) {
    super(id);
  }

  /** A new link in force, with an identity of its own. */
  static made(fields: ProformaLinkFields): ProformaLink {
    return new ProformaLink(Identity.new(), fields, null);
  }

  static fromPersistence(stored: ProformaLinkView): ProformaLink {
    const { id, kind, targetReference, reason, by, at, removal } = stored;
    return new ProformaLink(
      Identity.fromString(id),
      { kind, targetReference, reason, by, at },
      removal,
    );
  }

  inForce(): boolean {
    return this.removed === null;
  }

  view(): ProformaLinkView {
    return Object.freeze({
      id: this.id.asString(),
      ...this.fields,
      removal: this.removed,
    });
  }

  /** Removed for good. */
  markRemoved(removal: ProformaLinkRemoval): void {
    if (!this.inForce()) {
      throw new Error(`Link ${this.id.asString()} is already removed`);
    }
    this.removed = removal;
  }
}

/** A link in force as the checks between pro-formas read it: whose it is, and what it points at. */
export interface LinkStanding {
  /** The new pro-forma's reference. */
  readonly holder: string;
  readonly link: Pick<ProformaLinkFields, 'kind' | 'targetReference'>;
}

/** Whether a replacement among `inForce` points at the pro-forma: it has one at a time, and can't be reopened meanwhile. */
export function isReplaced(
  inForce: readonly LinkStanding[],
  reference: string,
): boolean {
  return inForce.some(
    ({ link }) =>
      link.kind === 'replacement' && link.targetReference === reference,
  );
}

/** Whether linking `holder` to `target` would close a circle: following the links from the target leads back to it, or it is itself. */
export function closesCircle(
  inForce: readonly LinkStanding[],
  holder: string,
  target: string,
): boolean {
  const next = new Map(
    inForce.map((each) => [each.holder, each.link.targetReference]),
  );
  const passed = new Set<string>();
  let current: string | undefined = target;
  while (current !== undefined && !passed.has(current)) {
    if (current === holder) return true;
    passed.add(current);
    current = next.get(current);
  }
  return false;
}
