/** A folder of the product tree as every client reads it: flat, with its parent. */
export class ProductFolderReadModel {
  constructor(
    public readonly id: string,
    /** `null` for a folder at the root. */
    public readonly parentId: string | null,
    public readonly name: string,
    public readonly code: string,
    public readonly fullName: string,
    public readonly fullCode: string,
  ) {}
}
