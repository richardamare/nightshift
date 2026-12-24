import * as A from "./cycle-a.refused.ts" // expect: import(no-cycle)

export const second = (): number => A.first()
