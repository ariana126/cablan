import { Identity, ValueObject } from '@framework/domain';

/** One folder on a path through the product tree. */
export interface TreeSegment {
  readonly id: string;
  readonly name: string;
  readonly code: string;
}

/**
 * Where a node sits in the product tree: the folders from the root down to
 * the one holding it (none for the root). A node's full name is the names
 * along the path and its own, joined by one space; its full code the codes,
 * joined by `/`. Nothing is de-duplicated: «مس» under «مس» is «مس مس».
 */
export class TreePath extends ValueObject {
  static readonly NAME_SEPARATOR = ' ';
  static readonly CODE_SEPARATOR = '/';

  private constructor(private readonly segments: readonly TreeSegment[]) {
    super();
  }

  static root(): TreePath {
    return new TreePath([]);
  }

  /** The path through `segments`, root first. */
  static of(segments: readonly TreeSegment[]): TreePath {
    return new TreePath(
      segments.map(({ id, name, code }) => ({ id, name, code })),
    );
  }

  /** The folder this path leads to — `null` for the root. */
  public folderId(): Identity | null {
    const last = this.segments.at(-1);
    return last === undefined ? null : Identity.fromString(last.id);
  }

  public passesThrough(folderId: Identity): boolean {
    return this.segments.some((segment) => segment.id === folderId.asString());
  }

  /** The path one folder further down. */
  public extendedWith(segment: TreeSegment): TreePath {
    return TreePath.of([...this.segments, segment]);
  }

  /** The full name of the folder the path leads to — empty for the root. */
  public fullName(): string {
    return this.segments
      .map((segment) => segment.name)
      .join(TreePath.NAME_SEPARATOR);
  }

  /** The full code of the folder the path leads to — empty for the root. */
  public fullCode(): string {
    return this.segments
      .map((segment) => segment.code)
      .join(TreePath.CODE_SEPARATOR);
  }

  /**
   * The full name of a node named `name` at the end of this path — an empty
   * `name` (a path-named product without a closing phrase, issue #141) is
   * dropped rather than leaving a trailing space.
   */
  public fullNameOf(name: string): string {
    return [...this.segments.map((segment) => segment.name), name]
      .filter((part) => part !== '')
      .join(TreePath.NAME_SEPARATOR);
  }

  /** The full code of a node coded `code` at the end of this path. */
  public fullCodeOf(code: string): string {
    return [...this.segments.map((segment) => segment.code), code].join(
      TreePath.CODE_SEPARATOR,
    );
  }
}
