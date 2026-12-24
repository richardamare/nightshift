import * as Self from "@/self-cycle.refused.ts" // expect: import(no-cycle), import(no-self-import)

export const one = 1

export const again = (): number => Self.one
