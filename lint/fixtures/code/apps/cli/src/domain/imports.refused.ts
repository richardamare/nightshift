import * as BunServices from "@effect/platform-bun/BunServices" // expect: eslint(no-restricted-imports)
import * as Root from "effect" // expect: eslint(no-restricted-imports)
import * as Command from "effect/cli/Command" // expect: eslint(no-restricted-imports)
import * as Effect from "effect/Effect" // expect: eslint(no-restricted-imports)
import * as FileSystem from "effect/FileSystem" // expect: eslint(no-restricted-imports)
import type * as HttpClient from "effect/http/HttpClient" // expect: eslint(no-restricted-imports)
import * as Schema from "effect/Schema" // expect: eslint(no-restricted-imports)
import * as SqlClient from "effect/sql/SqlClient" // expect: eslint(no-restricted-imports)
import * as Marked from "marked" // expect: eslint(no-restricted-imports)
import * as OtherFolder from "@/server/imports.accepted.ts" // expect: eslint(no-restricted-imports)

export const used = [BunServices, Root, Command, Effect, FileSystem, Schema, SqlClient, Marked, OtherFolder]

export type Used = typeof HttpClient
