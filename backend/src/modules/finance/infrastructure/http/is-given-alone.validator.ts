import { registerDecorator, ValidationArguments } from 'class-validator';

/** The property is not given together with `other`: at most one of the two has a value (`null` is none). */
export function IsGivenAlone(other: string): PropertyDecorator {
  return (target: object, propertyName: string | symbol) => {
    const property = propertyName.toString();
    registerDecorator({
      name: 'isGivenAlone',
      target: target.constructor,
      propertyName: property,
      constraints: [other],
      options: { message: `give either ${other} or ${property}, not both` },
      validator: {
        validate(_: unknown, { object }: ValidationArguments): boolean {
          const values = new Map(Object.entries(object));
          return (values.get(other) ?? null) === null;
        },
      },
    });
  };
}
