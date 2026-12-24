/**
 * The client of the server on this computer. It takes and gives the types of the domain. What goes wrong on the way is
 * an error with a sentence of its own.
 */
import * as Context from "effect/Context"
import * as Effect from "effect/Effect"
import * as FetchHttpClient from "effect/http/FetchHttpClient"
import * as HttpClientError from "effect/http/HttpClientError"
import * as HttpApiClient from "effect/http-api/HttpApiClient"
import * as Layer from "effect/Layer"
import * as Match from "effect/Match"
import * as Option from "effect/Option"
import * as Api from "@/api/Api.ts"
import type * as Message from "@/domain/Message.ts"
import type * as Run from "@/domain/Run.ts"
import * as Unforeseen from "@/failure/Unforeseen.ts"
import * as Schema from "@/lib/Schema.ts"
import type * as Sentence from "@/lib/Sentence.ts"
import * as Utf8 from "@/lib/Utf8.ts"
import * as Settings from "@/settings/Settings.ts"

/** Nothing listens on the port, so nothing was sent. */
export class NoServer extends Schema.TaggedError<NoServer, { readonly brand: unique symbol }>()("NoServer", {}) {
  override get message(): Sentence.Sentence {
    return `No server is running, so start one with "nightshift serve", or set NIGHTSHIFT_PORT to the port of yours.`
  }
}

/** The connection broke or the time passed, so what became of the request is not known. */
export class NoAnswer extends Schema.TaggedError<NoAnswer, { readonly brand: unique symbol }>()("NoAnswer", {
  /** The command that shows whether what was sent is saved. A request that only reads has none. */
  look: Schema.Option(Schema.String)
}) {
  override get message(): Sentence.Sentence {
    const broke = "The connection to the server broke or no answer came in 30 seconds"
    return Option.match(this.look, {
      onNone: (): Sentence.Sentence => `${broke}, so try again.`,
      onSome: (look): Sentence.Sentence => `${broke}, so it may be saved: look with "${look}" before you send it again.`
    })
  }
}

/** Something answered, and not as this server answers: another program or version, or a defect of the server. */
export class WrongAnswer extends Schema.TaggedError<WrongAnswer, { readonly brand: unique symbol }>()(
  "WrongAnswer",
  {}
) {
  override get message(): Sentence.Sentence {
    return `The answer is not one that Nightshift expects, so check what listens on the port of NIGHTSHIFT_PORT and what "nightshift serve" printed.`
  }
}

const Coded = Schema.Struct({ code: Schema.String })

const asCoded = Schema.decodeUnknownOption(Coded)

const wrongAnswer = () => new WrongAnswer()

/**
 * What a failure of the request itself says about the answer. It is told by the code of the platform, when the cause
 * has one, and else by the kind of the failure.
 */
const failed = ({ cause, reason }: HttpClientError.HttpClientError, look: Option.Option<string>) => {
  const noAnswer = () => new NoAnswer({ look })
  return Option.match(asCoded(cause), {
    onNone: () =>
      Match.value(reason).pipe(
        Match.tag("StatusCodeError", "DecodeError", "EmptyBodyError", wrongAnswer),
        Match.orElse(noAnswer)
      ),
    onSome: ({ code }) =>
      Match.value(code).pipe(
        Match.when("ECONNREFUSED", () => new NoServer()),
        Match.whenOr("Malformed_HTTP_Response", "UnexpectedRedirect", wrongAnswer),
        Match.orElse(noAnswer)
      )
  })
}

/** A request that is given 30 seconds, with every way it can fail on the way as one of the errors above. */
const answered =
  (look: Option.Option<string>) =>
  <A, E, R>(request: Effect.Effect<A, E | HttpClientError.HttpClientError | Schema.SchemaError, R>) =>
    request.pipe(
      Effect.mapError((error): E | NoServer | NoAnswer | WrongAnswer => {
        if (HttpClientError.isHttpClientError(error)) return failed(error, look)
        return Schema.isSchemaError(error) ? wrongAnswer() : error
      }),
      Effect.timeoutOrElse({ duration: "30 seconds", orElse: () => Effect.fail(new NoAnswer({ look })) })
    )

const make = Effect.gen(function* () {
  const port = yield* Settings.port
  const { runs } = yield* HttpApiClient.make(Api.Api, { baseUrl: `http://127.0.0.1:${port}` })

  const create = Effect.fn("Client.create")(function* (brief: Schema.Text) {
    yield* Effect.annotateCurrentSpan({ byteSize: Utf8.byteSize(brief) })
    const { id } = yield* runs.create({ payload: { brief } }).pipe(
      answered(Option.some("nightshift run list")),
      Effect.tapErrorTag("BriefIncomplete", ({ sections }) => Effect.annotateCurrentSpan({ sections }))
    )
    yield* Effect.annotateCurrentSpan({ runId: id })
    return id
  }, Unforeseen.instead)

  const addMessage = Effect.fn("Client.addMessage")(function* (id: Run.Id, text: Message.Text) {
    yield* Effect.annotateCurrentSpan({ runId: id, byteSize: Utf8.byteSize(text) })
    yield* runs
      .addMessage({ params: { id: String(id) }, payload: { text } })
      .pipe(answered(Option.some(`nightshift run show ${id}`)))
  }, Unforeseen.instead)

  const show = Effect.fn("Client.show")(function* (id: Run.Id) {
    yield* Effect.annotateCurrentSpan({ runId: id })
    const run = yield* runs.show({ params: { id: String(id) } }).pipe(answered(Option.none()))
    yield* Effect.annotateCurrentSpan({ messageCount: run.messages.length })
    return run
  }, Unforeseen.instead)

  const list = runs.list().pipe(answered(Option.none()), Unforeseen.instead, Effect.withSpan("Client.list"))

  return { create, addMessage, show, list }
})

export class Client extends Context.Service<Client, Effect.Success<typeof make>>()("nightshift/Client") {}

// The client connects to the server itself. A proxy that the environment names would be given every brief, and a
// redirect would send it where the answer says.
const directly: BunFetchRequestInit = { proxy: false, redirect: "error" }

const http = FetchHttpClient.layer.pipe(Layer.provide(Layer.succeed(FetchHttpClient.RequestInit, directly)))

/** The client of the server that listens on the port of the settings. */
export const layer = Layer.effect(Client, make).pipe(Layer.provide(http))
