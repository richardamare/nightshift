/**
 * The server of the API: its handlers over the store, behind the local guard, on 127.0.0.1. A failure of the store or
 * an unforeseen one in a handler leaves one line in the log, which holds no text of a brief or message.
 */
import * as BunHttpServer from "@effect/platform-bun/BunHttpServer"
import * as Effect from "effect/Effect"
import * as FileSystem from "effect/FileSystem"
import * as HttpRouter from "effect/http/HttpRouter"
import * as HttpApiBuilder from "effect/http-api/HttpApiBuilder"
import * as Layer from "effect/Layer"
import * as Path from "effect/Path"
import * as Predicate from "effect/Predicate"
import * as Schema from "effect/Schema"
import * as Api from "@/api/Api.ts"
import * as Brief from "@/domain/Brief.ts"
import * as Message from "@/domain/Message.ts"
import * as RunId from "@/domain/RunId.ts"
import * as Text from "@/domain/Text.ts"
import * as Store from "@/store/Store.ts"
import * as LocalOnly from "@/server/LocalOnly.ts"

export class DataFolderNotMade extends Schema.TaggedError<DataFolderNotMade, { readonly brand: unique symbol }>()(
  "DataFolderNotMade",
  { folder: Schema.String }
) {}

export class DatabaseNotOpened extends Schema.TaggedError<DatabaseNotOpened, { readonly brand: unique symbol }>()(
  "DatabaseNotOpened",
  { file: Schema.String, reason: Schema.String }
) {}

export class PortInUse extends Schema.TaggedError<PortInUse, { readonly brand: unique symbol }>()("PortInUse", {
  port: Schema.Int
}) {}

/**
 * Makes the data folder when it is missing, readable by its owner only, and gives the path of the database file in it.
 * A folder that is there already keeps its permissions.
 */
export const databaseIn = Effect.fn("Server.databaseIn")(function* (folder: string) {
  const fileSystem = yield* FileSystem.FileSystem
  const path = yield* Path.Path
  // The platform's error names the folder in its message, so it must not be the error that ends the span.
  yield* fileSystem
    .makeDirectory(folder, { recursive: true, mode: 0o700 })
    .pipe(Effect.mapError(() => new DataFolderNotMade({ folder })))
  return path.join(folder, "nightshift.db")
})

/** A failure of the store is logged with its reason and answered without it. */
const storeFailed = ({ reason }: Store.StoreFailed) =>
  Effect.logError("The store failed.").pipe(
    Effect.annotateLogs({ reason }),
    Effect.andThen(Effect.fail(new Api.StoreFailed()))
  )

/** A defect answers 500. Its message could hold anything, so the line in the log says nothing of it. */
const unforeseen = <A, E, R>(handler: Effect.Effect<A, E, R>) =>
  Effect.tapDefect(handler, () => Effect.logError("A request failed for a reason nobody foresaw."))

const handlers = HttpApiBuilder.group(Api.Api, "runs", (runs) =>
  Effect.map(Store.Store, (store) =>
    runs.handleAll({
      create: Effect.fn("Server.create")(function* ({ payload }) {
        yield* Effect.annotateCurrentSpan({ byteSize: Text.byteSize(payload.brief) })
        const brief = yield* Effect.suspend(() => Effect.fromResult(Brief.accept(payload.brief))).pipe(
          Effect.withSpan("Brief.accept"),
          Effect.tapError(({ problems }) =>
            Effect.annotateCurrentSpan({ sections: problems.map(({ section }) => section) })
          )
        )
        const id = yield* store.create(brief).pipe(Effect.catchTag("StoreFailed", storeFailed))
        yield* Effect.annotateCurrentSpan({ runId: id })
        return { id }
      }, unforeseen),
      list: Effect.fn("Server.list")(function* () {
        return yield* store.list.pipe(Effect.catchTag("StoreFailed", storeFailed))
      }, unforeseen),
      show: Effect.fn("Server.show")(function* ({ params }) {
        const id = yield* Effect.fromResult(RunId.parse(params.id))
        yield* Effect.annotateCurrentSpan({ runId: id })
        const run = yield* store.show(id).pipe(Effect.catchTag("StoreFailed", storeFailed))
        yield* Effect.annotateCurrentSpan({ messageCount: run.messages.length })
        return run
      }, unforeseen),
      addMessage: Effect.fn("Server.addMessage")(function* ({ params, payload }) {
        yield* Effect.annotateCurrentSpan({ byteSize: Text.byteSize(payload.text) })
        const id = yield* Effect.fromResult(RunId.parse(params.id))
        yield* Effect.annotateCurrentSpan({ runId: id })
        const text = yield* Effect.fromResult(Message.accept(payload.text))
        yield* store.addMessage(id, text).pipe(Effect.catchTag("StoreFailed", storeFailed))
      }, unforeseen)
    })
  )
)

/** What a server on this port answers with, on a store that is given to it. */
export const routes = (port: number) =>
  Layer.mergeAll(HttpApiBuilder.layer(Api.Api).pipe(Layer.provide(handlers)), LocalOnly.layer(port))

/**
 * The HTTP server on 127.0.0.1. Bun throws when the port is taken, and that one defect becomes an error. The errors the
 * platform declares are about looking up a host name, which an address does not need, so they stay defects.
 */
const listener = (port: number) =>
  Layer.effectContext(
    Layer.build(BunHttpServer.layer({ hostname: "127.0.0.1", port })).pipe(
      Effect.orDie,
      Effect.catchDefect((defect) =>
        Predicate.hasProperty(defect, "code") && defect.code === "EADDRINUSE"
          ? Effect.fail(new PortInUse({ port }))
          : Effect.die(defect)
      )
    )
  )

const database = (file: string) =>
  Layer.effectContext(
    Layer.build(Store.layer(file)).pipe(Effect.mapError(({ reason }) => new DatabaseNotOpened({ file, reason })))
  )

/** The server on this port, keeping everything in this database file. The file is opened before the port is. */
export const layer = (port: number, file: string) =>
  HttpRouter.serve(routes(port), { disableLogger: true, disableListenLog: true }).pipe(
    Layer.provide(listener(port)),
    Layer.provide(database(file))
  )
