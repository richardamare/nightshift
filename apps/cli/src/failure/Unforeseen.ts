/**
 * What stands for a failure nobody foresaw. The message of such a failure can hold anything, a path or a text among it,
 * so it goes into no span and reaches no person.
 */
import * as Effect from "effect/Effect"
import * as Schema from "@/lib/Schema.ts"
import type * as Sentence from "@/lib/Sentence.ts"

export class Unforeseen extends Schema.TaggedError<Unforeseen, { readonly brand: unique symbol }>()("Unforeseen", {}) {
  override get message(): Sentence.Sentence {
    return "Nightshift failed for a reason nobody foresaw."
  }
}

/** The work with this defect in place of any other, so a span around it ends without a word of that one. */
export const instead = <A, E, R>(work: Effect.Effect<A, E, R>): Effect.Effect<A, E, R> =>
  Effect.catchDefect(work, () => Effect.die(new Unforeseen()))
