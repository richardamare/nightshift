import * as Effect from "effect/Effect"

export const program = Effect.gen(function* () {
  yield* Effect.log("kept")
  yield* Effect.log("kept too")
})
