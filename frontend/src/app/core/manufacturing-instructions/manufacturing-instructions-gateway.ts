import { Injectable, inject } from '@angular/core';
import { map, Observable } from 'rxjs';

import {
  ManufacturingInstructionControllerGet200,
  RegisterManufacturingInstructionDto,
  UpdateManufacturingInstructionDto,
} from '../../api/model';
import { ManufacturingInstructionsService } from '../../api/manufacturing-instructions/manufacturing-instructions.service';
import { DependentKind, RecordDependents } from '../http/record-has-dependents';

/** One material line of an MI, named by its catalog id. */
export interface AppMiMaterial {
  readonly id: string;
  readonly name: string;
}

/** One component of an MI, named by its catalog id, with its materials in order. */
export interface AppMiComponent {
  readonly id: string;
  readonly name: string;
  readonly materials: readonly AppMiMaterial[];
}

/**
 * An MI («روش تولید»): the recipe of one product variation — its product, a unique MI code, the
 * standard length and the ordered composition (design
 * `docs/superpowers/specs/2026-12-07-manufacturing-information-design.md`). Standard BOMs sit under
 * it; the newest registered is its current one (`currentStandardBomId`, `null` while it has none).
 */
export interface AppManufacturingInstruction {
  readonly id: string;
  readonly miCode: string;
  readonly standardLength: number;
  readonly productId: string;
  /** The product's full name, as the MI holds it. */
  readonly productName: string;
  readonly productCode: string | null;
  readonly components: readonly AppMiComponent[];
  readonly standardBomCount: number;
  readonly currentStandardBomId: string | null;
}

function toAppManufacturingInstruction(
  item: ManufacturingInstructionControllerGet200,
): AppManufacturingInstruction {
  return {
    id: item.id ?? '',
    miCode: item.miCode ?? '',
    standardLength: item.standardLength ?? 0,
    productId: item.productId ?? '',
    productName: item.productName ?? '',
    productCode: item.productCode ?? null,
    components: (item.components ?? []).map((component) => ({
      id: component.componentId ?? '',
      name: component.name ?? '',
      materials: (component.materials ?? []).map((material) => ({
        id: material.materialId ?? '',
        name: material.name ?? '',
      })),
    })),
    standardBomCount: item.standardBomCount ?? 0,
    currentStandardBomId: item.currentStandardBomId ?? null,
  };
}

/**
 * The MIs. Every production role reads them; the System Admin, Management and the Factory Manager
 * write — the API answers 403 for anyone else. An MI in use (a standard BOM, an order or a daily BOM
 * refers to it) is refused with 409 `record-has-dependents`, except the System Admin's corrections.
 */
@Injectable({ providedIn: 'root' })
export class ManufacturingInstructionsGateway {
  private readonly api = inject(ManufacturingInstructionsService);

  /** Every MI by MI code — or only `productId`'s. */
  list(productId?: string): Observable<AppManufacturingInstruction[]> {
    return this.api
      .manufacturingInstructionControllerList(productId === undefined ? undefined : { productId })
      .pipe(map((list) => (list.items ?? []).map(toAppManufacturingInstruction)));
  }

  /** Answers the MI as registered, so the page can offer its standard BOM straight away. */
  register(mi: RegisterManufacturingInstructionDto): Observable<AppManufacturingInstruction> {
    return this.api
      .manufacturingInstructionControllerRegister(mi)
      .pipe(map(toAppManufacturingInstruction));
  }

  update(id: string, changes: UpdateManufacturingInstructionDto): Observable<void> {
    return this.api
      .manufacturingInstructionControllerUpdate(id, changes)
      .pipe(map(() => undefined));
  }

  /**
   * The records that use an MI (issue #147) — the entries a 409 `record-has-dependents` would carry,
   * read before the System Admin confirms a correction so the confirmation can say what it touches.
   */
  dependents(id: string): Observable<readonly RecordDependents[]> {
    return this.api.manufacturingInstructionControllerDependents(id).pipe(
      map((answer) =>
        (answer.dependents ?? []).map((entry) => ({
          kind: entry.kind as DependentKind,
          count: entry.count ?? entry.names?.length ?? 0,
          names: entry.names ?? [],
        })),
      ),
    );
  }

  delete(id: string): Observable<void> {
    return this.api.manufacturingInstructionControllerDelete(id);
  }
}
