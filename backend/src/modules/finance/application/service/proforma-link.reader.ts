import { ProformaLinkView } from '@finance/domain/value/proforma-link';

/** A link in force (area 7b), with the new pro-forma's record that holds it. */
export interface ProformaLinkRow {
  /** The new pro-forma's reference; the old one is the link's target. */
  readonly holder: string;
  /** The holder record's version, which a removal of the link must name. */
  readonly holderVersion: number;
  readonly link: ProformaLinkView;
}

/**
 * The pro-forma links in force (area 7b, design §5.4), all of them in one
 * read — a small table, and following a chain for a circle needs any of
 * them. A write reads it inside its transaction, holding the customer's
 * lock; a page reads it plainly.
 */
export abstract class ProformaLinkReader {
  abstract inForce(): Promise<readonly ProformaLinkRow[]>;
}
