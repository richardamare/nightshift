import * as Effect from "effect/Effect"
import * as Stream from "effect/Stream"

export const value = await Effect.runPromise(Effect.succeed(1)) // expect: nightshift(effect-only)

const items = Stream.toAsyncIterable(Stream.succeed(value))
for await (const item of items) Effect.runSync(Effect.log(item)) // expect: nightshift(effect-only)

await using resource = { [Symbol.asyncDispose]: () => Effect.runPromise(Effect.void) } // expect: nightshift(effect-only)
export const held = resource
