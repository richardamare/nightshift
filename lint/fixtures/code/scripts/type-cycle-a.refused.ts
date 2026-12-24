import type * as B from "./type-cycle-b.refused.ts" // expect: import(no-cycle)

export type First = { readonly next: B.Second | null }
