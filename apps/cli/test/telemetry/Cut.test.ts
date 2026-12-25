import { assert, describe, it } from "@effect/vitest"
import * as Cause from "effect/Cause"
import * as Effect from "effect/Effect"
import * as Exit from "effect/Exit"
import * as Tracer from "effect/Tracer"
import * as Cut from "@/telemetry/Cut.ts"
import * as Recording from "../recording.ts"

/** A word that stands for what must not leave. */
const marker = "zanzibar"

/** Runs the work in a span that is cut and gives that span as the tracer under the cut got it. */
const cut = <A, E>(work: Effect.Effect<A, E>) =>
  Effect.gen(function* () {
    const { spans, tracer } = Recording.recording()
    const linked = Tracer.externalSpan({ traceId: "a".repeat(32), spanId: "b".repeat(16) })
    yield* work.pipe(
      Effect.withSpan("work", { links: [{ span: linked, attributes: { [marker]: marker } }] }),
      Effect.withTracer(Cut.tracer(tracer)),
      Effect.exit
    )
    const [span, ...others] = spans
    if (span === undefined || others.length > 0 || !("exit" in span.status)) {
      return yield* Effect.die("one ended span was expected")
    }
    return { span, exit: span.status.exit }
  })

/** The names, messages and stacks of the errors that an exit has. */
const errors = (exit: Exit.Exit<unknown, unknown>) =>
  Exit.isFailure(exit)
    ? exit.cause.reasons.map((reason) => {
        if (Cause.isInterruptReason(reason)) return "interrupted"
        const error = Cause.isFailReason(reason) ? reason.error : reason.defect
        if (!(error instanceof Error)) return "not an error"
        return [
          Cause.isFailReason(reason) ? "Fail" : "Die",
          error.name,
          error.message,
          error.stack,
          reason.annotations.size
        ]
      })
    : []

describe("a span that is sent", () => {
  it.effect("has of a failure its type alone, and no value of a success", () =>
    Effect.gen(function* () {
      const tagged = { _tag: "RunNotFound", message: marker, stack: marker }
      const cases: ReadonlyArray<readonly [Effect.Effect<unknown, unknown>, string, string]> = [
        [Effect.fail(tagged), "Fail", "RunNotFound"],
        [Effect.die(new TypeError(marker, { cause: marker })), "Die", "TypeError"],
        [Effect.die(marker), "Die", "Unknown"],
        [Effect.die(undefined), "Die", "Unknown"],
        [Effect.fail({ _tag: 1, name: 2, message: marker }), "Fail", "Unknown"]
      ]
      for (const [work, reason, type] of cases) {
        const { exit } = yield* cut(work)
        assert.deepStrictEqual(errors(exit), [[reason, type, type, "", 0]])
        const strings = Recording.stringsIn(exit)
        assert.deepStrictEqual(
          strings.filter((found) => found.includes(marker)),
          []
        )
      }

      assert.deepStrictEqual((yield* cut(Effect.succeed(marker))).exit, Exit.void)
      assert.deepStrictEqual(errors((yield* cut(Effect.interrupt)).exit), ["interrupted"])
    })
  )

  it.effect("has the attributes of the list, on itself and on its events, and no link", () =>
    Effect.gen(function* () {
      const attributes = { runId: 1, "server.address": marker, "url.path": marker, [marker]: marker }
      const { span } = yield* cut(
        Effect.gen(function* () {
          yield* Effect.annotateCurrentSpan(attributes)
          const current = yield* Effect.currentSpan
          current.event("Said.", 1n, { reason: "locked", "effect.cause": marker })
          current.event("Said.", 2n)
          current.addLinks([{ span: current, attributes: {} }])
        })
      )

      assert.deepStrictEqual(Object.fromEntries(span.attributes), { runId: 1 })
      assert.deepStrictEqual(span.events, [
        ["Said.", 1n, { reason: "locked" }],
        ["Said.", 2n, {}]
      ])
      assert.deepStrictEqual(span.links, [])
    })
  )
})
