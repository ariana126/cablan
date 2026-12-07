import { Injectable, inject } from '@angular/core';
import { map, Observable } from 'rxjs';

import {
  RegisterStandardBomDto,
  StandardBomControllerList200Item,
  UpdateStandardBomDto,
} from '../../api/model';
import { StandardBomsService } from '../../api/standard-boms/standard-boms.service';

/** The shape this app works with — every field always present, unlike the generated response item. */
export interface AppStandardBomMaterial {
  readonly id: string;
  readonly name: string;
  readonly weight: number;
}

export interface AppStandardBomComponent {
  readonly id: string;
  readonly name: string;
  readonly materials: AppStandardBomMaterial[];
}

/**
 * A standard BOM («آنالیز استاندارد»): a measuring standard under one MI, a weight for every line of
 * the MI's composition. `miCode`, `standardLength` and the product are read through its MI. The
 * MI's newest is its current one (`isCurrent`, «جاری»); «فعال» (`active`) is the sales flag and has
 * nothing to do with it.
 */
export interface AppStandardBom {
  readonly id: string;
  readonly manufacturingInstructionId: string;
  readonly miCode: string;
  readonly standardLength: number;
  readonly active: boolean;
  readonly description: string;
  readonly productId: string;
  /** The product's full name, through the MI. */
  readonly productName: string;
  /** ISO instant. */
  readonly registeredAt: string;
  readonly isCurrent: boolean;
  readonly components: AppStandardBomComponent[];
}

function toAppStandardBom(item: StandardBomControllerList200Item): AppStandardBom {
  return {
    id: item.id ?? '',
    manufacturingInstructionId: item.manufacturingInstructionId ?? '',
    miCode: item.miCode ?? '',
    standardLength: item.standardLength ?? 0,
    active: item.active ?? false,
    description: item.description ?? '',
    productId: item.productId ?? '',
    productName: item.productName ?? '',
    registeredAt: item.registeredAt ?? '',
    isCurrent: item.isCurrent ?? false,
    components: (item.components ?? []).map((component) => ({
      id: component.id ?? '',
      name: component.name ?? '',
      materials: (component.materials ?? []).map((material) => ({
        id: material.id ?? '',
        name: material.name ?? '',
        weight: material.weight ?? 0,
      })),
    })),
  };
}

/**
 * Management-, Factory-Manager- and System-Admin-only access to registering, editing or deleting a
 * standard BOM — see `features/standard-boms` for how the UI turns a 403 from those calls into an
 * access-denied state. The composition is its MI's; a standard BOM only sends a weight for each of
 * the MI's `(componentId, materialId)` lines.
 */
@Injectable({ providedIn: 'root' })
export class StandardBomsGateway {
  private readonly api = inject(StandardBomsService);

  list(): Observable<AppStandardBom[]> {
    return this.api.standardBomControllerList().pipe(map((items) => items.map(toAppStandardBom)));
  }

  /** Every standard BOM of one MI, inactive ones included, in registration order — what the System
   * Admin's correction of that MI's composition gives weights for (issue #136). */
  listOfMi(manufacturingInstructionId: string): Observable<AppStandardBom[]> {
    return this.api
      .standardBomControllerList({ manufacturingInstructionId })
      .pipe(map((items) => items.map(toAppStandardBom)));
  }

  register(standardBom: RegisterStandardBomDto): Observable<void> {
    return this.api.standardBomControllerRegister(standardBom).pipe(map(() => undefined));
  }

  update(id: string, changes: UpdateStandardBomDto): Observable<void> {
    return this.api.standardBomControllerUpdate(id, changes);
  }

  delete(id: string): Observable<void> {
    return this.api.standardBomControllerDelete(id);
  }
}
