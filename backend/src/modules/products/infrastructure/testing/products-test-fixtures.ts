import { PrismaService } from '@framework/infrastructure';
import { Injectable } from '@nestjs/common';
import { ProductFolderNotFound } from '@products/application/exceptions';
import { ProductName } from '@products/domain/value/product-name.vo';
import { TreeNodeCode } from '@products/domain/value/tree-node-code.vo';
import { TreeNodeName } from '@products/domain/value/tree-node-name.vo';
import { TreePath, TreeSegment } from '@products/domain/value/tree-path.vo';

import { LegacyFolderDto } from './dto/legacy-folder.dto';
import { LegacyProductDto } from './dto/legacy-product.dto';
import { migrationSql } from './migration-sql';

/**
 * State no client can reach any more, set up for an external test runner:
 * products without a family, and folders, as before products were classified
 * (issue #149), coded with any text, as before the system gave the codes
 * (issue #148); products stored before the product tree — no code, no full
 * name, at the root, a name others may share; and the migration that carried
 * every product over. Mounted only at `NODE_ENV=test`
 * (`ProductsTestingModule`).
 *
 * Written as rows, past the aggregates and the tree's rules: no event and no
 * audit entry.
 */
@Injectable()
export class ProductsTestFixtures {
  constructor(private readonly prisma: PrismaService) {}

  async legacyProduct(body: LegacyProductDto): Promise<string> {
    const product = await this.prisma.product.create({
      data: await this.productRow(body),
      select: { id: true },
    });
    return product.id;
  }

  async legacyFolder(body: LegacyFolderDto): Promise<string> {
    const parentId = body.parentId ?? null;
    await this.pathTo(parentId);
    const folder = await this.prisma.productFolder.create({
      data: {
        parentId,
        name: TreeNodeName.fromString(body.name).asString(),
        code: TreeNodeCode.fromStored(body.code).asString(),
      },
      select: { id: true },
    });
    return folder.id;
  }

  /** That migration's SQL, run again over every product there is. */
  async carryOver(): Promise<void> {
    await this.prisma.$executeRawUnsafe(
      migrationSql('product_classification_carry_over'),
    );
  }

  private async productRow(body: LegacyProductDto) {
    const name = ProductName.fromString(body.name);
    if (body.code === undefined) {
      return { name: name.asString() };
    }
    const folderId = body.folderId ?? null;
    const location = await this.pathTo(folderId);
    const code = TreeNodeCode.fromStored(body.code).asString();
    // Named by its path, as the old tree did — typed whole, as the naming by
    // path is gone.
    const fullName = location.fullNameOf(name.asString());
    return {
      name: fullName,
      code,
      folderId,
      fullName,
      fullCode: location.fullCodeOf(code),
    };
  }

  private async pathTo(folderId: string | null): Promise<TreePath> {
    const segments: TreeSegment[] = [];
    let next = folderId;
    while (next !== null) {
      const folder = await this.prisma.productFolder.findUnique({
        where: { id: next },
      });
      if (folder === null) {
        throw ProductFolderNotFound.withId(next);
      }
      segments.unshift(folder);
      next = folder.parentId;
    }
    return TreePath.of(segments);
  }
}
