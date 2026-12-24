/** What the server does for each endpoint: it reads the request into the domain, asks the store and answers. */
import * as Effect from "effect/Effect"
import * as HttpApiBuilder from "effect/http-api/HttpApiBuilder"
import * as Api from "@/api/Api.ts"
import * as Brief from "@/domain/Brief.ts"
import * as Message from "@/domain/Message.ts"
import * as Run from "@/domain/Run.ts"
import * as Unforeseen from "@/failure/Unforeseen.ts"
import * as Schema from "@/lib/Schema.ts"
import * as Utf8 from "@/lib/Utf8.ts"
import * as Database from "@/store/Database.ts"
import * as Store from "@/store/Store.ts"

/**
 * What a handler leaves of a failure in the log and in its span, neither of which holds text of a brief or message. A
 * failure of the database is logged with its reason and answered without it. A defect answers 500. Its message could
 * hold anything, so its line says nothing of it and the span ends with another defect.
 */
const logged = <A, E, R>(handler: Effect.Effect<A, E | Database.Failed, R>) =>
  handler.pipe(
    Effect.catchIf(Schema.is(Database.Failed), ({ reason }) =>
      Effect.logError("The store failed.").pipe(
        Effect.annotateLogs({ reason }),
        Effect.andThen(Effect.fail(new Api.StoreFailed()))
      )
    ),
    Effect.tapDefect(() => Effect.logError("A request failed for a reason nobody foresaw.")),
    Unforeseen.instead
  )

/** The check of a brief, in a span of its own. */
const acceptBrief = Effect.fn("Brief.accept")((text: Schema.Text) => Effect.fromResult(Brief.accept(text)))

/** The id of the run that the path names. The span of the handler gets it. */
const runId = (typed: string) =>
  Effect.fromResult(Run.parseId(typed)).pipe(Effect.tap((id) => Effect.annotateCurrentSpan({ runId: id })))

const create = HttpApiBuilder.handler(
  Api.Api,
  "runs",
  "create",
  Effect.fn("Server.create")(function* ({ payload }) {
    yield* Effect.annotateCurrentSpan({ byteSize: Utf8.byteSize(payload.brief) })
    const brief = yield* acceptBrief(payload.brief).pipe(
      Effect.tapError(({ problems }) =>
        Effect.annotateCurrentSpan({ sections: problems.map(({ section }) => section) })
      )
    )
    const store = yield* Store.Store
    const id = yield* store.create(brief)
    yield* Effect.annotateCurrentSpan({ runId: id })
    return { id }
  }, logged)
)

const list = HttpApiBuilder.handler(
  Api.Api,
  "runs",
  "list",
  Effect.fn("Server.list")(function* () {
    const store = yield* Store.Store
    return yield* store.list
  }, logged)
)

const show = HttpApiBuilder.handler(
  Api.Api,
  "runs",
  "show",
  Effect.fn("Server.show")(function* ({ params }) {
    const id = yield* runId(params.id)
    const store = yield* Store.Store
    const run = yield* store.show(id)
    yield* Effect.annotateCurrentSpan({ messageCount: run.messages.length })
    return run
  }, logged)
)

const addMessage = HttpApiBuilder.handler(
  Api.Api,
  "runs",
  "addMessage",
  Effect.fn("Server.addMessage")(function* ({ params, payload }) {
    yield* Effect.annotateCurrentSpan({ byteSize: Utf8.byteSize(payload.text) })
    const id = yield* runId(params.id)
    const text = yield* Effect.fromResult(Message.accept(payload.text))
    const store = yield* Store.Store
    yield* store.addMessage(id, text)
  }, logged)
)

/** Every endpoint of the runs, over the store. */
export const layer = HttpApiBuilder.group(Api.Api, "runs", (runs) => runs.handleAll({ create, list, show, addMessage }))
