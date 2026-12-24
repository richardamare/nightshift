import * as Effect from "effect/Effect"

export const forgotten = (): void => {
  // expect-next-line: directive
  /** @effect-diagnostics-next-line floatingEffect:off */
  Effect.log("lost")
}
