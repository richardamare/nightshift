import * as SqliteClient from "@effect/sql-sqlite-bun/SqliteClient" // expect: eslint(no-restricted-imports)
import * as Kit from "drizzle-kit" // expect: eslint(no-restricted-imports)
import * as Drizzle from "drizzle-orm" // expect: eslint(no-restricted-imports)
import type * as Sqlite from "drizzle-orm/sqlite-core" // expect: eslint(no-restricted-imports)
import * as SqlClient from "effect/sql/SqlClient" // expect: eslint(no-restricted-imports)

export const used = [SqliteClient, Kit, Drizzle, SqlClient]

export type Used = typeof Sqlite
