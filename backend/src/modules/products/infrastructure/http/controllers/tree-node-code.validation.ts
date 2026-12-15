import { toAsciiDigits } from '@framework/domain';

// The `code` of an edit (issue #148), shared by the folder's and the
// product's DTO: absent, or two digits from 01 to 99 once trimmed and in
// English digits. Anything else — empty and `null` included, hence
// `ValidateIf(codeIsSent)` and not `IsOptional` — is a 400 on `code`, rather
// than the value object's 500.

/** How the OpenAPI spec describes it. */
export const TREE_NODE_CODE_DESCRIPTION =
  'Its own code in the product tree: two digits, 01 to 99, Persian digits stored as English ones, free among its siblings. Absent keeps the one it has';

export const TREE_NODE_CODE_REFUSAL = {
  message: 'code must be two digits, from 01 to 99',
};

export const asTypedCode = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? toAsciiDigits(value.trim()) : value;

export const codeIsSent = (_: object, value: unknown): boolean =>
  value !== undefined;
