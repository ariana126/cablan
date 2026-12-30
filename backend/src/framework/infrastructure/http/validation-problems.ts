import { ValidationError } from '@nestjs/common';

/** One entry of a validation problem's `errors`. */
export interface ValidationProblem {
  readonly field: string;
  readonly message: string;
}

/**
 * Put on a validator of a nested property — `{ context: REPORTED_BY_PATH }` —
 * to report its failure under the full path (`activities.0.notes`). Every
 * other nested failure is reported under the body's own property.
 */
export const REPORTED_BY_PATH = { reportedByPath: true } as const;

export function validationProblems(
  errors: readonly ValidationError[],
): ValidationProblem[] {
  return errors.flatMap((error) => {
    const below = failuresBelow(error, error.property);
    const byPath = below
      .filter((failure) => isReportedByPath(failure.error))
      .map(({ field, error }) => ({ field, message: messageOf(error) }));
    // The property's own entry stands for everything not reported by path.
    const own = { field: error.property, message: messageOf(error) };
    const allByPath = byPath.length > 0 && byPath.length === below.length;
    return error.constraints || !allByPath ? [own, ...byPath] : byPath;
  });
}

/** Every nested property that failed a validator of its own. */
function failuresBelow(
  parent: ValidationError,
  path: string,
): { field: string; error: ValidationError }[] {
  return (parent.children ?? []).flatMap((error) => {
    const field = `${path}.${error.property}`;
    return [
      ...(error.constraints ? [{ field, error }] : []),
      ...failuresBelow(error, field),
    ];
  });
}

function isReportedByPath(error: ValidationError): boolean {
  return Object.values(error.contexts ?? {}).some(
    (context: Partial<typeof REPORTED_BY_PATH>) => context.reportedByPath,
  );
}

function messageOf(error: ValidationError): string {
  return Object.values(error.constraints ?? {}).join(', ');
}
