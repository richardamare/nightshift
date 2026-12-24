import * as Effect from "effect/Effect"

// expect-next-line: directive
// @effect-diagnostics floatingEffect:off
export const forgotten = (): void => {
  Effect.log("lost")
}
