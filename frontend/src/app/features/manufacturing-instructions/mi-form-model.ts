/** One material row of the MI form: the catalog material chosen, and the one the row opened with. */
export interface MiMaterialFormModel {
  /** The catalog material the picker names (`''` until one is picked). */
  readonly materialId: string;
  /** The material this row opened with, on an edit — kept even when the picker changes, so the row
   * is then that line's replacement (issue #136). Absent for a row added in this session. */
  readonly openedId?: string;
}

/** One component row of the MI form, with its material rows in order. */
export interface MiComponentFormModel {
  readonly componentId: string;
  readonly materials: MiMaterialFormModel[];
  /** Same idea as `MiMaterialFormModel.openedId`, one level up. */
  readonly openedId?: string;
}

/** The MI form: its product, MI code, standard length (`NaN` while empty, as an emptied number
 * input reads back — signal forms take no `null`) and composition. */
export interface MiFormModel {
  readonly productId: string;
  readonly miCode: string;
  readonly standardLength: number;
  readonly components: MiComponentFormModel[];
}
