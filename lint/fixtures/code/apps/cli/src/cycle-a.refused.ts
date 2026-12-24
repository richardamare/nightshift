import * as B from "@/cycle-b.refused.ts" // expect: import(no-cycle)

export const first = (): number => B.second()
