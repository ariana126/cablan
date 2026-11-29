/** What deleting a folder would delete: the folder and every folder below it. */
export class ProductFolderDeletionReadModel {
  constructor(public readonly folderCount: number) {}
}
