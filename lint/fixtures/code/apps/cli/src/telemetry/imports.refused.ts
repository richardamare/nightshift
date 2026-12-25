import * as Drizzle from "drizzle-orm" // expect: eslint(no-restricted-imports)
import * as Root from "effect" // expect: eslint(no-restricted-imports)
import * as SqlClient from "effect/sql/SqlClient" // expect: eslint(no-restricted-imports)

export const used = [Drizzle, Root, SqlClient]
