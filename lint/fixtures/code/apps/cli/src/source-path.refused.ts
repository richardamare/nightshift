import * as Sibling from "./source-path.accepted.ts" // expect: nightshift(source-path)
import * as Around from "../src/source-path.accepted.ts" // expect: nightshift(source-path)
import * as Detour from "@/domain/../source-path.accepted.ts" // expect: nightshift(source-path)

export const used = [Sibling, Around, Detour]
