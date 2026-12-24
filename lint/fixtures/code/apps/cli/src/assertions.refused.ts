export const cast = (value: unknown) => value as string // expect: typescript(consistent-type-assertions), typescript(no-unsafe-type-assertion)
export const double = (value: string) => value as unknown as number // expect: typescript(consistent-type-assertions), typescript(no-unsafe-type-assertion)
export const present = (value: string | null): string => value! // expect: typescript(no-non-null-assertion)

export const later = (): string => {
  let value!: string // expect: nightshift(effect-only), eslint(no-unassigned-vars)
  return value
}

export class Holder {
  name!: string // expect: nightshift(effect-only)
  accessor title!: string // expect: nightshift(effect-only)
}
