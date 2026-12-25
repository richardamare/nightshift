/**
 * What takes the place of a collector of traces and of Effect DevTools in a test: it keeps all that is sent to it, byte
 * for byte, and reads the spans out of it.
 */
import * as Effect from "effect/Effect"
import * as Schema from "effect/Schema"

/** Serves until the scope closes. */
const serving = <A extends { readonly stop: (force: boolean) => unknown }>(start: () => A) =>
  Effect.acquireRelease(Effect.sync(start), (server) => Effect.sync(() => void server.stop(true)))

/** A collector that answers each request with this status, or takes it and never answers. */
export const collector = (answer: number | "never" = 200) =>
  Effect.gen(function* () {
    const received: Array<string> = []
    const bodies: Array<string> = []
    const given = { up: 0 }
    const server = yield* serving(() =>
      Bun.serve({
        hostname: "127.0.0.1",
        port: 0,
        fetch: async (request) => {
          const body = await request.text()
          bodies.push(body)
          received.push([request.method, request.url, JSON.stringify([...request.headers]), body].join("\n"))
          request.signal.addEventListener("abort", () => void (given.up += 1))
          if (answer === "never") return new Promise<Response>(() => {})
          return new Response("{}", { status: answer, headers: { "content-type": "application/json" } })
        }
      })
    )
    return { port: Number(server.port), requests: () => received, bodies: () => bodies, givenUp: () => given.up }
  })

/** Effect DevTools as far as its client needs it: it answers a ping and keeps every frame. */
export const devtools = Effect.gen(function* () {
  const frames: Array<string> = []
  const server = yield* serving(() =>
    Bun.serve({
      hostname: "127.0.0.1",
      port: 0,
      fetch: (request, self) => (self.upgrade(request) ? undefined : new Response(null, { status: 426 })),
      websocket: {
        message: (socket, message) => {
          const frame = String(message)
          frames.push(frame)
          if (frame.includes('"Ping"')) socket.send('{"_tag":"Pong"}\n')
        }
      }
    })
  )
  return { port: Number(server.port), requests: () => frames }
})

const Value = Schema.Struct({
  stringValue: Schema.optionalKey(Schema.String),
  intValue: Schema.optionalKey(Schema.Union([Schema.Finite, Schema.String])),
  boolValue: Schema.optionalKey(Schema.Boolean)
})

const Attributes = Schema.Array(Schema.Struct({ key: Schema.String, value: Value }))

const Span = Schema.Struct({
  traceId: Schema.String,
  spanId: Schema.String,
  parentSpanId: Schema.optionalKey(Schema.String),
  name: Schema.String,
  attributes: Attributes,
  events: Schema.Array(Schema.Struct({ name: Schema.String, attributes: Attributes }))
})

export type Span = typeof Span.Type

const Body = Schema.fromJsonString(
  Schema.Struct({
    resourceSpans: Schema.Array(
      Schema.Struct({
        resource: Schema.Struct({ attributes: Attributes }),
        scopeSpans: Schema.Array(Schema.Struct({ spans: Schema.Array(Span) }))
      })
    )
  })
)

const decode = Schema.decodeUnknownSync(Body)

/** The attributes as a record of their values. */
export const valuesOf = (attributes: typeof Attributes.Type) =>
  Object.fromEntries(
    attributes.map(({ key, value }) => [key, value.stringValue ?? value.intValue ?? value.boolValue ?? value])
  )

/** The spans of the bodies that a collector was sent, and the resource of each body. */
export const read = (bodies: ReadonlyArray<string>) => {
  const sent = bodies.flatMap((body) => decode(body).resourceSpans)
  return {
    resources: sent.map(({ resource }) => valuesOf(resource.attributes)),
    spans: sent.flatMap(({ scopeSpans }) => scopeSpans.flatMap(({ spans }) => spans))
  }
}
