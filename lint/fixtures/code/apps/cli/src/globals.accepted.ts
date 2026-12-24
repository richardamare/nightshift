import * as Console from "effect/Console"
import * as DateTime from "effect/DateTime"
import * as Effect from "effect/Effect"
import * as Schema from "@/lib/Schema.ts"

export const program = Effect.gen(function* () {
  const now = yield* DateTime.now
  yield* Effect.sleep("1 second")
  yield* Console.log(DateTime.formatIso(now))
})

export const decodeNumber = Schema.decodeUnknownEffect(Schema.fromJsonString(Schema.Int))

// A local name that happens to match a global is not the global.
export const shadowed = (process: { readonly pid: number }): number => process.pid
