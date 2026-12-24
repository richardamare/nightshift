import * as BunServices from "@effect/platform-bun/BunServices"
import * as FileSystem from "effect/FileSystem"
import * as Path from "effect/Path"

export const used = [BunServices, FileSystem, Path]

export const here = import.meta.url

export const folder = import.meta["dir"]
