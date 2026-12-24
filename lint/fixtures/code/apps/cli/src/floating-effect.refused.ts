import * as Effect from "effect/Effect"

export const forgotten = (): void => {
  Effect.log("lost") // expect: TS377001
}

export const program = Effect.gen(function* () {
  Effect.log("lost") // expect: TS377001
  yield* Effect.log("kept")
})
