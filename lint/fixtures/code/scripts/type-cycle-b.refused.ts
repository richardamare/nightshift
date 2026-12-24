import type * as A from "./type-cycle-a.refused.ts" // expect: import(no-cycle)

export type Second = { readonly next: A.First | null }
