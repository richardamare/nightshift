import * as SqliteClient from "@effect/sql-sqlite-bun/SqliteClient" // expect: eslint(no-restricted-imports)
import * as Kit from "drizzle-kit" // expect: eslint(no-restricted-imports)
import * as Drizzle from "drizzle-orm" // expect: eslint(no-restricted-imports)
import type * as Sqlite from "drizzle-orm/sqlite-core" // expect: eslint(no-restricted-imports)
import * as Root from "effect" // expect: eslint(no-restricted-imports)
import * as Schema from "effect/Schema" // expect: eslint(no-restricted-imports)
import * as SqlClient from "effect/sql/SqlClient" // expect: eslint(no-restricted-imports)
import * as Marked from "marked" // expect: eslint(no-restricted-imports)
import * as DevToolsBarrel from "effect/devtools" // expect: eslint(no-restricted-imports)
import * as DevTools from "effect/devtools/DevToolsClient" // expect: eslint(no-restricted-imports)
import * as Observability from "effect/observability" // expect: eslint(no-restricted-imports)
import * as Otlp from "effect/observability/OtlpTracer" // expect: eslint(no-restricted-imports)

export const used = [SqliteClient, Kit, Drizzle, Root, Schema, SqlClient, Marked, DevToolsBarrel, DevTools, Observability, Otlp]

export type Used = typeof Sqlite
