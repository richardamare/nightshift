import * as BunServices from "@effect/platform-bun/BunServices" // expect: eslint(no-restricted-imports)
import * as Root from "effect" // expect: eslint(no-restricted-imports)
import * as Command from "effect/cli/Command" // expect: eslint(no-restricted-imports)
import * as Effect from "effect/Effect" // expect: eslint(no-restricted-imports)
import * as FileSystem from "effect/FileSystem" // expect: eslint(no-restricted-imports)
import type * as HttpClient from "effect/http/HttpClient" // expect: eslint(no-restricted-imports)
import * as SqlClient from "effect/sql/SqlClient" // expect: eslint(no-restricted-imports)
import * as OtherFolder from "../namespace-import.accepted.ts" // expect: eslint(no-restricted-imports), nightshift(source-path)
// A folder of its own named like the package; no such file exists.
import * as LikeMarked from "../server/marked" // expect: eslint(no-restricted-imports), nightshift(source-path), TS2307

export const used = [BunServices, Root, Command, Effect, FileSystem, SqlClient, OtherFolder, LikeMarked]

export type Used = typeof HttpClient
