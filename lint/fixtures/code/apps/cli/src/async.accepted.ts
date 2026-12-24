import * as Effect from "effect/Effect"

export const doubled = Effect.gen(function* () {
  const value = yield* Effect.succeed(2)
  return value * 2
})
