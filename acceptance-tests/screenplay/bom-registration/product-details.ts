import { freshMaterialCode } from './material-details';

export interface NewMaterialInComponent {
  /** Every material must be registered with a unique code — see `freshMaterialCode`. */
  code: string;
  name: string;
}

export interface NewComponentInProduct {
  name: string;
  materials: NewMaterialInComponent[];
}

/**
 * How a product's full name is made: `automatic` — the family's name, then the values it shows, in
 * the family's name order; `manual` — exactly as typed. Its place in the tree is its family and
 * values' either way.
 */
export type ProductNaming = 'automatic' | 'manual';

export interface NewProductDetails {
  /** The product's **full name** — what every step names a product by. Empty where the step names
   * none: it is then automatically named, whatever that makes. */
  name: string;
  components: NewComponentInProduct[];
  /**
   * What the step says of the product's classification, as names. Absent, the product is the one
   * whose automatic name is `name` in some family, or else a manually named product of the suite's
   * default family (`product-classification-records.ts#theClassificationOf` decides).
   */
  classification?: StatedClassification;
  /** The same, stated as the folder the product is in («شبکه › UTP › مس»): its family, then its
   * values in tree order. */
  folder?: string;
  /** Absent: automatic where the classification is stated or found, manual in the default family. */
  naming?: ProductNaming;
  /** A code nobody can give today («CAT6-01», «TMP-1»): the product is stored as one from before the
   * classification, at the root with that code (`testing/products/legacy-products`). */
  legacyCode?: string;
}

/** A product's family and some or all of its attribute values, by name. */
export interface StatedClassification {
  /** Absent where the step leaves it to the name («محصول "کابل شبکه …" با نوع کابل "ساده"»). */
  family?: string;
  /** By attribute name. One left out takes a value the family allows. */
  values: Record<string, string>;
}

let sequence = 0;
const nextSequence = (): number => (sequence += 1);

/**
 * A fresh, valid set of details for a brand-new raw material, nested inside a component — distinct
 * on every call the same way `screenplay/bom-registration/material-details.ts#freshMaterialDetails`
 * is, though this feature never tests material-name uniqueness the way the standalone materials
 * feature does.
 */
export const freshMaterialInComponent = (
  overrides: Partial<NewMaterialInComponent> = {},
): NewMaterialInComponent => {
  const n = nextSequence();
  return {
    code: freshMaterialCode(),
    name: `مواد اولیه تست ${n}-${Date.now()}`,
    ...overrides,
  };
};

/**
 * A fresh, valid set of details for a brand-new component, nested inside a product — one default
 * material, satisfying "قانون: هر جز حداقل یک مواد اولیه دارد" out of the box. Pass
 * `{ materials: [] }` to get a deliberately invalid, materials-less component for that rule's
 * negative scenarios.
 */
export const freshComponentInProduct = (
  overrides: Partial<NewComponentInProduct> = {},
): NewComponentInProduct => {
  const n = nextSequence();
  return {
    name: `جز تست ${n}-${Date.now()}`,
    materials: [freshMaterialInComponent()],
    ...overrides,
  };
};

/**
 * A fresh, valid set of details for a brand-new product — one default component (itself carrying
 * one default material), satisfying "قانون: هر محصول حداقل یک جز دارد" out of the box. Pass
 * `{ components: [] }` to get a deliberately invalid, component-less product for that rule's
 * negative scenarios.
 */
export const freshProductDetails = (
  overrides: Partial<NewProductDetails> = {},
): NewProductDetails => {
  const n = nextSequence();
  return {
    name: `محصول تست ${n}-${Date.now()}`,
    components: [freshComponentInProduct()],
    ...overrides,
  };
};

export interface RegisteredProduct {
  id: string;
  name: string;
}

/**
 * Tracks products this suite has registered over the course of a scenario, so a *different* actor
 * from the one who registered them (the "بدون دسترسی" access-control scenarios' whole point) can
 * still address them by id, and so a UI-driving task can address them by their (possibly
 * still-current) name. Deliberately plain module state, not a Serenity `Notepad`, mirroring
 * `screenplay/bom-registration/component-details.ts`'s equivalent registry for the same reason:
 * this is a fact about the system, not one actor's own secret. Every scenario starts from a
 * truncated database (`support/hooks.ts`), so nothing here needs resetting between scenarios — it
 * is simply overwritten before it is next read.
 */
let lastRegisteredProduct: RegisteredProduct | undefined;
const registeredProductsByName = new Map<string, RegisteredProduct>();

export const rememberRegisteredProduct = (product: RegisteredProduct): void => {
  lastRegisteredProduct = product;
  registeredProductsByName.set(product.name, product);
};

export const theLastRegisteredProduct = (): RegisteredProduct => {
  if (!lastRegisteredProduct) {
    throw new Error(
      'No product has been registered yet in this scenario — expected a preceding ' +
        '"اینکه یک محصول در سیستم ثبت شده باشد" (or similar) step.',
    );
  }
  return lastRegisteredProduct;
};

export const theProductRegisteredWithName = (
  name: string,
): RegisteredProduct => {
  const product = registeredProductsByName.get(name);
  if (!product) {
    throw new Error(
      `No product named "${name}" has been registered yet in this scenario.`,
    );
  }
  return product;
};

/**
 * The last thing an actor attempted to submit for this feature — a full `NewProductDetails` for a
 * registration attempt, a `Partial<NewProductDetails>` for a name edit, or a list of nested
 * components/materials for the "multiple" rules — so the `Then` step that follows can check the
 * system against exactly what was tried, without a Cucumber step having to repeat the data. Mirrors
 * `screenplay/bom-registration/component-details.ts`'s equivalent.
 */
let lastAttempt: unknown;

export const rememberAttempt = <T>(value: T): void => {
  lastAttempt = value;
};

/**
 * The ids of every product, noted before a form that was only opened — «فرم ثبت محصول جدید را باز
 * می کند», then cancelled or closed — so «محصول جدیدی ثبت نشده باشد» has something to compare with
 * when no attempt names a product (`register-product.ts#noteEveryProduct`).
 */
let notedProductIds: string[] | undefined;

export const noteTheProductIds = (ids: string[]): void => {
  notedProductIds = [...ids];
};

export const theNotedProductIds = (): string[] | undefined => notedProductIds;

/** Run before every scenario (`support/hooks.ts`): a `Then` whose action remembered nothing fails
 * saying so, instead of judging the previous scenario's attempt. The noted product ids go too. */
export const forgetTheProductAttempt = (): void => {
  lastAttempt = undefined;
  notedProductIds = undefined;
};

export const theAttempt = <T>(): T => {
  if (lastAttempt === undefined) {
    throw new Error(
      'Nothing has been attempted yet in this scenario — expected a preceding ' +
        '"اطلاعات محصول جدید را وارد می کند" (or similar) step.',
    );
  }
  return lastAttempt as T;
};
