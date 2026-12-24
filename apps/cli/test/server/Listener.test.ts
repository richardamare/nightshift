import { assert, describe, it } from "@effect/vitest"
import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"
import * as Listener from "@/server/Listener.ts"
import * as Nightshift from "../program/nightshift.ts"

describe("the listener", () => {
  it.effect("says that its port is in use", () =>
    Effect.gen(function* () {
      const port = yield* Nightshift.freePort
      yield* Layer.build(Listener.layer(port))

      const refused = yield* Effect.flip(Layer.build(Listener.layer(port)))

      assert.deepStrictEqual(refused, new Listener.PortInUse({ port }))
      assert.strictEqual(
        refused.sentence,
        `Port ${port} is in use, so stop what listens on it or set NIGHTSHIFT_PORT to another.`
      )
      assert.strictEqual(refused.message, "")
    })
  )
})
