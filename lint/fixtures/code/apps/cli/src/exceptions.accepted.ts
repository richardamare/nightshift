import * as Data from "effect/Data"
import * as Effect from "effect/Effect"

export class Refused extends Data.TaggedError("Refused")<{ readonly cause: unknown }> {}

export const host = (text: string) =>
  Effect.try({ try: () => new URL(text).host, catch: (cause) => new Refused({ cause }) })
