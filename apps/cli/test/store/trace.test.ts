import * as BunServices from "@effect/platform-bun/BunServices"
import { assert, layer } from "@effect/vitest"
import * as Cause from "effect/Cause"
import * as Effect from "effect/Effect"
import * as Exit from "effect/Exit"
import * as Logger from "effect/Logger"
import * as Tracer from "effect/Tracer"
import * as Brief from "../../src/domain/Brief.ts"
import * as Message from "../../src/domain/Message.ts"
import * as RunId from "../../src/domain/RunId.ts"
import * as Store from "../../src/store/Store.ts"
import * as Database from "./database.ts"

/** A word that is in every text the store is given here. */
const marker = "zanzibar"

/**
 * Every string that a value holds, however deep: the messages, stacks and causes of errors and the fields that only
 * their objects have.
 */
const stringsIn = (value: unknown, seen = new Set<object>()): ReadonlyArray<string> => {
  if (typeof value !== "object" || value === null) return [String(value)]
  if (seen.has(value)) return []
  seen.add(value)
  const held =
    value instanceof Map || value instanceof Set
      ? [...value]
      : [
          ...Object.getOwnPropertyNames(value).map((name) => Reflect.get(value, name)),
          // A message can be a getter of the class, which the object does not list.
          ...(value instanceof Error ? [value.message, value.stack] : [])
        ]
  return held.flatMap((inside) => stringsIn(inside, seen))
}

/** What an exporter could take from a span. The value of an effect that succeeded is not part of it. */
const exported = (span: Tracer.NativeSpan) => {
  const exit = span.status._tag === "Ended" ? span.status.exit : Exit.void
  const failure = Exit.isFailure(exit)
    ? [exit.cause, Cause.prettyErrors(exit.cause, { includeCauseInStack: true })]
    : []
  return [span.name, span.attributes, span.events, failure]
}

layer(BunServices.layer)("the traces of the store", (it) => {
  it.effect("name each operation and hold no word of a text", () =>
    Effect.gen(function* () {
      const spans: Array<Tracer.NativeSpan> = []
      const logs: Array<unknown> = []
      const tracer = Tracer.make({
        span: (options) => {
          const span = new Tracer.NativeSpan(options)
          spans.push(span)
          return span
        }
      })
      const logger = Logger.make((entry) => {
        logs.push([entry.message, entry.cause])
      })
      const traced = <A, E, R>(work: Effect.Effect<A, E, R>) =>
        work.pipe(Effect.withTracer(tracer), Effect.provide(Logger.layer([logger, Logger.tracerLogger])))

      const file = yield* Database.newFile
      const brief = Brief.Brief.make(`# Goal\n${marker}\n# Done when\n${marker}`)
      const text = Message.MessageText.make(marker)
      const run = RunId.RunId.make(1)

      yield* Effect.gen(function* () {
        const store = yield* Store.Store
        yield* traced(store.create(brief))
        yield* traced(store.addMessage(run, text))
        yield* traced(store.show(run))
        yield* traced(store.list)

        // Both saves fail at their insert, and then a row that holds the word cannot be read.
        yield* Database.query(
          file,
          "CREATE TRIGGER stop AFTER INSERT ON events BEGIN SELECT RAISE(FAIL, 'stopped by the test'); END"
        )
        yield* Effect.flip(traced(store.create(brief)))
        yield* Effect.flip(traced(store.addMessage(run, text)))
        yield* Database.query(file, "DROP TRIGGER stop")
        yield* Database.query(
          file,
          `INSERT INTO events (run_id, kind, text, at) VALUES (1, 'message_added', '${marker}', '${marker}')`
        )
        yield* Effect.flip(traced(store.show(run)))
      }).pipe(Effect.provide(Store.layer(file)))

      const attributesOf = (name: string) =>
        spans.filter((span) => span.name === name).map((span) => Object.fromEntries(span.attributes))
      const bytes = (value: string) => new TextEncoder().encode(value).length

      assert.deepStrictEqual(attributesOf("Store.create")[0], { byteSize: bytes(brief), runId: 1 })
      assert.deepStrictEqual(attributesOf("Store.addMessage")[0], { runId: 1, byteSize: bytes(text) })
      assert.deepStrictEqual(attributesOf("Store.show")[0], { runId: 1, messageCount: 1 })
      assert.strictEqual(attributesOf("Store.list").length, 1)

      const strings = stringsIn(spans.map(exported))
      // The statements and what SQLite said are there, so the search reaches into the failures.
      assert.isTrue(strings.some((found) => found.includes('insert into "events"')))
      assert.isTrue(strings.some((found) => found.includes("stopped by the test")))
      assert.deepStrictEqual(
        strings.filter((found) => found.includes(marker)),
        []
      )
      assert.deepStrictEqual(logs, [])
    })
  )
})
