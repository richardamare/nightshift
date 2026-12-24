import * as BunShell from "bun" // expect: nightshift(effect-only)
import * as Sqlite from "bun:sqlite" // expect: nightshift(effect-only)
import * as ChildProcess from "child_process" // expect: nightshift(effect-only)
import * as BareFs from "fs" // expect: nightshift(effect-only)
import * as BarePromises from "fs/promises" // expect: nightshift(effect-only)
import * as Fs from "node:fs" // expect: nightshift(effect-only)
import * as Promises from "node:fs/promises" // expect: nightshift(effect-only)
import type * as Timers from "node:timers/promises" // expect: nightshift(effect-only)
import * as Process from "process" // expect: nightshift(effect-only)
import * as BareTimers from "timers/promises" // expect: nightshift(effect-only)

export * from "node:path" // expect: nightshift(effect-only), nightshift(namespace-import), TS2498
export { tmpdir } from "node:os" // expect: nightshift(effect-only), nightshift(namespace-import)

import Legacy = require("node:fs") // expect: nightshift(effect-only), nightshift(namespace-import), TS1294
export const lazy = () => import("node:url") // expect: nightshift(effect-only), nightshift(namespace-import)
export type Inline = import("node:fs").Stats // expect: nightshift(effect-only), nightshift(namespace-import), typescript(consistent-type-imports)

export const environment = import.meta.env // expect: nightshift(effect-only)
export const quoted = import.meta["env"] // expect: nightshift(effect-only)
export const { env } = import.meta // expect: nightshift(effect-only)
export const meta = import.meta // expect: nightshift(effect-only)
export const required = (): unknown => import.meta.require("node:fs") // expect: nightshift(effect-only)

export const used = [BunShell, Sqlite, ChildProcess, BareFs, BarePromises, Fs, Promises, Process, BareTimers, Legacy]
export type Used = typeof Timers
