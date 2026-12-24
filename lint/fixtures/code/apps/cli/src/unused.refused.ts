import * as Effect from "effect/Effect" // expect: eslint(no-unused-vars), TS6133

type Unused = string // expect: eslint(no-unused-vars), TS6196

export const variable = (): number => {
  const unused = 1 // expect: eslint(no-unused-vars), TS6133
  return 2
}

export const parameter = (unused: string): number => 1 // expect: eslint(no-unused-vars), TS6133

export const leading = (unused: string, used: string): string => used // expect: TS6133
