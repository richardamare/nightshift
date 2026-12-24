/** The database file: opening it, its settings and migrations, and every way it can fail. */
import * as SqliteClient from "@effect/sql-sqlite-bun/SqliteClient"
import * as Drizzle from "drizzle-orm"
import type * as DrizzleErrors from "drizzle-orm/effect-core/errors"
import * as SqliteDrizzle from "drizzle-orm/effect-sqlite-bun"
import * as Migrator from "drizzle-orm/effect-sqlite-bun/migrator"
import * as Cause from "effect/Cause"
import * as Context from "effect/Context"
import * as Effect from "effect/Effect"
import * as FileSystem from "effect/FileSystem"
import * as Layer from "effect/Layer"
import * as Match from "effect/Match"
import * as Path from "effect/Path"
import * as Predicate from "effect/Predicate"
import * as SqlError from "effect/sql/SqlError"
import * as Schema from "@/lib/Schema.ts"
import type * as Sentence from "@/lib/Sentence.ts"

export class FolderNotMade extends Schema.TaggedError<FolderNotMade, { readonly brand: unique symbol }>()(
  "DataFolderNotMade",
  {}
) {
  override get message(): Sentence.Sentence {
    return "The data folder cannot be made, so check NIGHTSHIFT_HOME and the permissions above it."
  }
}

/** The database file, which stands in the data folder. */
const fileName = "nightshift.db"

export class NotOpened extends Schema.TaggedError<NotOpened, { readonly brand: unique symbol }>()("DatabaseNotOpened", {
  reason: Schema.String
}) {
  override get message(): Sentence.Sentence {
    return `The database ${fileName} in the data folder cannot be opened: ${this.reason}.`
  }
}

/** An open database could not be read or written. The reason holds no text of a brief or message. */
export class Failed extends Schema.TaggedError<Failed, { readonly brand: unique symbol }>()("DatabaseFailed", {
  reason: Schema.String
}) {}

type AnyError =
  | SqlError.SqlError
  | DrizzleErrors.EffectDrizzleQueryError
  | DrizzleErrors.MigratorInitError
  | Schema.SchemaError

/** SQLite's own message, which says what failed and repeats no value that was given to the statement. */
const sqliteMessage = (error: unknown): string =>
  SqlError.isSqlError(error) && Predicate.isError(error.reason.cause)
    ? error.reason.cause.message
    : "a statement failed"

/** What went wrong, in SQLite's words or in fixed ones, so that nothing a failure says about the data goes on. */
const reasonOf = (error: AnyError): string =>
  Match.valueTags(error, {
    SqlError: sqliteMessage,
    EffectDrizzleQueryError: ({ cause }) => sqliteMessage(Cause.isCause(cause) ? Cause.squash(cause) : cause),
    MigratorInitError: () => "the migrations could not be applied",
    SchemaError: () => "a stored row is not an event"
  })

/** Work on the database, with every way it can fail turned into `Failed`. */
export const attempt = <A, R>(work: Effect.Effect<A, AnyError, R>): Effect.Effect<A, Failed, R> =>
  Effect.mapError(work, (error) => new Failed({ reason: reasonOf(error) }))

/**
 * Makes the data folder when it is missing, readable by its owner only, and gives the path of the database file in it.
 * A folder that is there already keeps its permissions.
 */
export const fileIn = Effect.fn("Database.fileIn")(function* (folder: string) {
  const fileSystem = yield* FileSystem.FileSystem
  const path = yield* Path.Path
  // The platform's error names the folder in its message, so it must not be the error that ends the span.
  yield* fileSystem
    .makeDirectory(folder, { recursive: true, mode: 0o700 })
    .pipe(Effect.mapError(() => new FolderNotMade()))
  return path.join(folder, fileName)
})

/** The database on a client that is open already, set up and with the migrations that its file lacks. */
const open = Effect.gen(function* () {
  const db = yield* SqliteDrizzle.makeWithDefaults()
  const path = yield* Path.Path
  const migrationsFolder = yield* Effect.orDie(path.fromFileUrl(new URL("../../migrations", import.meta.url)))
  // Both settings belong to the connection, so each open sets them. With them SQLite has a commit written to the disk
  // before it ends, on macOS also past the disk's own cache. No test cuts the power.
  yield* db.run(Drizzle.sql`PRAGMA synchronous = FULL`)
  yield* db.run(Drizzle.sql`PRAGMA fullfsync = 1`)
  // The migrator reads which migrations are applied before it begins a transaction of its own. This one takes the
  // write lock when it begins, so another program that opens the file at the same moment waits, and then reads them.
  yield* db.transaction(() => Migrator.migrate(db, { migrationsFolder }))
  return db
})

/** The open database, as Drizzle reads and writes it. */
export class Database extends Context.Service<Database, Effect.Success<typeof open>>()("nightshift/Database") {}

/** The database in this file, which is created when it is missing. */
export const layer = (file: string) =>
  Layer.effectContext(
    Layer.build(Layer.effect(Database, open).pipe(Layer.provide(SqliteClient.layer({ filename: file })))).pipe(
      Effect.mapError((error) => new NotOpened({ reason: reasonOf(error) }))
    )
  )
