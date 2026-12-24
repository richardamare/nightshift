/** A database file for a test, and SQL run on it past the store. */
import * as SqliteClient from "@effect/sql-sqlite-bun/SqliteClient"
import * as Effect from "effect/Effect"
import * as FileSystem from "effect/FileSystem"
import * as Path from "effect/Path"
import * as SqlClient from "effect/sql/SqlClient"

/** The path of a database file that does not exist yet, in a folder that goes with the test. */
export const newFile = Effect.gen(function* () {
  const fileSystem = yield* FileSystem.FileSystem
  const path = yield* Path.Path
  const folder = yield* fileSystem.makeTempDirectoryScoped({ prefix: "nightshift-store-" })
  return path.join(folder, "nightshift.db")
})

/** One statement on the file, over a connection of its own. */
export const query = (file: string, statement: string) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient
    return yield* sql.unsafe(statement)
  }).pipe(Effect.provide(SqliteClient.layer({ filename: file })))
