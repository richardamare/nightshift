/**
 * A database file for a test, the store on it and the briefs that are given to it, and past the store a statement run on
 * the file or its lock held.
 */
import * as SqliteClient from "@effect/sql-sqlite-bun/SqliteClient"
import * as Effect from "effect/Effect"
import * as FileSystem from "effect/FileSystem"
import * as Layer from "effect/Layer"
import * as Path from "effect/Path"
import * as Result from "effect/Result"
import * as SqlClient from "effect/sql/SqlClient"
import * as Brief from "@/domain/Brief.ts"
import * as Schema from "@/lib/Schema.ts"
import * as Database from "@/store/Database.ts"
import * as Store from "@/store/Store.ts"

/** The text as a brief that was accepted, which is what the server gives the store for a new run. */
export const accepted = (text: string): Brief.Accepted => Result.getOrThrow(Brief.accept(Schema.Text.make(text)))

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

/** Does the work while a connection of its own holds the write lock of the file, and gives the lock up with the work. */
export const locked = <A, E, R>(file: string, work: Effect.Effect<A, E, R>) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient
    // A transaction of this client takes the write lock when it begins.
    return yield* sql.withTransaction(work)
  }).pipe(Effect.provide(SqliteClient.layer({ filename: file })))
