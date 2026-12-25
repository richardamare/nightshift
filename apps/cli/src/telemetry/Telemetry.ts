/**
 * Where the spans of the program go: to a collector of traces and to Effect DevTools, each on a port of this computer
 * that a setting names. With neither, the program keeps its own tracer and connects to nothing. Sending says nothing
 * and fails nothing, so a command prints and ends the same whether anything takes its spans.
 */
import * as DevToolsClient from "effect/devtools/DevToolsClient"
import * as Effect from "effect/Effect"
import * as HttpClient from "effect/http/HttpClient"
import type * as HttpClientError from "effect/http/HttpClientError"
import type * as HttpClientResponse from "effect/http/HttpClientResponse"
import * as Layer from "effect/Layer"
import * as Logger from "effect/Logger"
import * as OtlpExporter from "effect/observability/OtlpExporter"
import * as OtlpResource from "effect/observability/OtlpResource"
import * as OtlpSerialization from "effect/observability/OtlpSerialization"
import * as OtlpTracer from "effect/observability/OtlpTracer"
import * as Option from "effect/Option"
import * as Socket from "effect/socket/Socket"
import * as Tracer from "effect/Tracer"
import * as Package from "../../package.json"
import * as DirectHttp from "@/client/DirectHttp.ts"
import * as Settings from "@/settings/Settings.ts"
import * as Cut from "@/telemetry/Cut.ts"

// Written here in full. What Effect reads from the environment for a resource could put anything into it.
const resource = OtlpResource.make({ serviceName: "nightshift", serviceVersion: Package.version })

const scope = { name: "nightshift", version: Package.version }

// A send is tried once, for 5 s. Effect tries again after a request that fails and after some statuses. Both are defects
// of this client, as an answer that does not come is, and after a defect Effect sends nothing for a minute. Without a
// limit, one send that is never answered would hold up all that follow.
const asDefect = (
  request: Effect.Effect<HttpClientResponse.HttpClientResponse, HttpClientError.HttpClientError>
): Effect.Effect<HttpClientResponse.HttpClientResponse, HttpClientError.HttpClientError> =>
  Effect.orDie(Effect.timeout(request, "5 seconds"))

const once = Layer.effect(
  HttpClient.HttpClient,
  Effect.map(HttpClient.HttpClient, (client) =>
    client.pipe(HttpClient.filterStatusOk, HttpClient.transformResponse(asDefect))
  )
).pipe(Layer.provide(DirectHttp.layer))

/**
 * The tracer that sends the spans that ended to the collector on this port each second. When its scope closes it sends
 * what is left and waits 300 ms for that at most.
 */
const collector = Effect.fnUntraced(function* (port: number) {
  const serialization = yield* OtlpSerialization.OtlpSerialization
  const exporter = yield* OtlpExporter.make({
    label: "OtlpTracer",
    url: `http://127.0.0.1:${port}/v1/traces`,
    headers: undefined,
    exportInterval: "1 second",
    maxBatchSize: 1000,
    shutdownTimeout: "300 millis",
    body: (spans: Array<OtlpTracer.OtlpSpan>) => [
      serialization.traces({ resourceSpans: [{ resource, scopeSpans: [{ scope, spans }] }] }),
      Effect.void
    ]
  })
  return OtlpTracer.makeWith({ onEnd: exporter.push })
})

/** The tracer that also sends each span of the one it is given to Effect DevTools on this port. */
const devtools = Effect.fnUntraced(function* (port: number, inner: Tracer.Tracer) {
  const client = yield* Layer.build(
    DevToolsClient.layer.pipe(
      Layer.provide(Socket.layerWebSocket(`ws://127.0.0.1:${port}`)),
      Layer.provide(Socket.layerWebSocketConstructorGlobal)
    )
  )
  return yield* DevToolsClient.makeTracer.pipe(Effect.provideService(Tracer.Tracer, inner), Effect.provide(client))
})

/** The tracer of the two ports, of which one at least is set. A span is cut before anything that sends it gets it. */
const sending = (traces: Option.Option<number>, devtoolsPort: Option.Option<number>) =>
  Effect.gen(function* () {
    const exporting = yield* Option.match(traces, {
      onNone: () => Effect.succeed(Tracer.nativeTracer),
      onSome: collector
    })
    const watched = yield* Option.match(devtoolsPort, {
      onNone: () => Effect.succeed(exporting),
      onSome: (port) => devtools(port, exporting)
    })
    return Cut.tracer(watched)
    // With no logger, a send that fails prints nothing.
  }).pipe(Effect.provide(Logger.layer([])))

export const layer = Layer.unwrap(
  Effect.gen(function* () {
    const traces = yield* Settings.tracesPort
    const devtoolsPort = yield* Settings.devtoolsPort
    if (Option.isNone(traces) && Option.isNone(devtoolsPort)) return Layer.empty
    return Layer.effect(Tracer.Tracer, sending(traces, devtoolsPort)).pipe(
      Layer.provide([once, OtlpExporter.layerFlusher, OtlpSerialization.layerJson])
    )
  })
)
