import * as Effect from "effect/Effect"

// The Effect type check obeys the text in a string too.
export const note = "@effect-diagnostics floatingEffect:off" // expect: directive

export const forgotten = (): void => {
  Effect.log("lost")
}
