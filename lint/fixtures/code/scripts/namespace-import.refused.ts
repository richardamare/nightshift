import { join } from "node:path" // expect: nightshift(namespace-import)
import Tools = require("node:util") // expect: nightshift(namespace-import), TS1294

export const used = [join, Tools]
