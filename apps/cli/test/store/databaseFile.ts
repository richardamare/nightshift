/** A database file for a test, the store on it, and SQL run on it past the store. */
import * as SqliteClient from "@effect/sql-sqlite-bun/SqliteClient"
import * as Effect from "effect/Effect"
import * as FileSystem from "effect/FileSystem"
import * as Layer from "effect/Layer"
import * as Path from "effect/Path"
import * as SqlClient from "effect/sql/SqlClient"
import * as Database from "@/store/Database.ts"
import * as Store from "@/store/Store.ts"

/** The path of a database file that does not exist yet, in a folder that goes with the test. */
export const newFile = Effect.gen(function* () {
  const fileSystem = yield* FileSystem.FileSystem
  const path = yield* Path.Path
  const folder = yield* fileSystem.makeTempDirectoryScoped({ prefix: "nightshift-store-" })
  return path.join(folder, "nightshift.db")
})

/** The store that keeps everything in this file, as the server puts it together. */
export const store = (file: string) => Store.layer.pipe(Layer.provide(Database.layer(file)))

/** One statement on the file, over a connection of its own. */
export const query = (file: string, statement: string) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient
    return yield* sql.unsafe(statement)
  }).pipe(Effect.provide(SqliteClient.layer({ filename: file })))
