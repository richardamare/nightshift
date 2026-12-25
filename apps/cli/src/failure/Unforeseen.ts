/**
 * What stands for a failure nobody foresaw. The message of such a failure can hold anything, a path or a text among it,
 * so it goes into no span and reaches no person. Its cause goes to the recorder, once, where an `Unforeseen` takes its
 * place.
 */
import * as Array from "effect/Array"
import * as Cause from "effect/Cause"
import * as Context from "effect/Context"
import * as Effect from "effect/Effect"
import * as Schema from "@/lib/Schema.ts"
import type * as Sentence from "@/lib/Sentence.ts"

export class Unforeseen extends Schema.TaggedError<Unforeseen, { readonly brand: unique symbol }>()("Unforeseen", {}) {
  override get message(): Sentence.Sentence {
    return "Nightshift failed for a reason nobody foresaw."
  }
}

/**
 * What keeps the cause of a failure nobody foresaw. It never fails. Without one that is provided, nothing is kept.
 */
export const Recorder = Context.Reference<(cause: Cause.Cause<unknown>) => Effect.Effect<void>>("nightshift/Recorder", {
  defaultValue: () => () => Effect.void
})

const isUnforeseen = Schema.is(Unforeseen)

/** Gives the recorder a cause with a defect. A defect that is an `Unforeseen` was recorded where it came to be. */
export const record = (cause: Cause.Cause<unknown>): Effect.Effect<void> =>
  Array.some(cause.reasons, (reason) => Cause.isDieReason(reason) && !isUnforeseen(reason.defect))
    ? Effect.gen(function* () {
        const keep = yield* Recorder
        yield* keep(cause)
      })
    : Effect.void

/**
 * The work with this defect in place of any other, so a span around it ends without a word of that one, whose cause is
 * recorded.
 */
export const instead = <A, E, R>(work: Effect.Effect<A, E, R>): Effect.Effect<A, E, R> =>
  Effect.catchCauseIf(work, Cause.hasDies, (cause) => Effect.andThen(record(cause), Effect.die(new Unforeseen())))
