import * as BunServices from "@effect/platform-bun/BunServices"
import { assert, layer } from "@effect/vitest"
import * as Cause from "effect/Cause"
import * as Effect from "effect/Effect"
import * as HttpRouter from "effect/http/HttpRouter"
import * as Layer from "effect/Layer"
import * as Unforeseen from "@/failure/Unforeseen.ts"
import * as Defects from "@/server/Defects.ts"
import * as Listener from "@/server/Listener.ts"
import * as Server from "@/server/Server.ts"
import * as Nightshift from "../program/nightshift.ts"
import * as Serving from "./serving.ts"

layer(BunServices.layer)("a defect that no handler caught", (it) => {
  it.effect("is answered 500 and recorded, unlike a request that cannot be read", () =>
    Effect.gen(function* () {
      const causes: Array<string> = []
      const port = yield* Nightshift.freePort
      const routes = Layer.mergeAll(Defects.layer, HttpRouter.add("GET", "/dies", Effect.die(new Error("zanzibar"))))

      // The API of the runs as well, whose decoding of a request can end in a defect that is answered 400.
      const api = yield* Nightshift.freePort

      yield* Layer.build(
        Layer.mergeAll(
          HttpRouter.serve(routes, { disableLogger: true, disableListenLog: true }).pipe(
            Layer.provide(Listener.layer(port))
          ),
          Server.app(api).pipe(Layer.provide(Serving.broken("zanzibar")), Layer.provide(Listener.layer(api)))
        )
      ).pipe(
        Effect.provideService(Unforeseen.Recorder, (cause: Cause.Cause<unknown>) =>
          Effect.sync(() => {
            causes.push(Cause.pretty(cause))
          })
        )
      )
      const refused = yield* Nightshift.send(api, Nightshift.posting("/runs", { brief: 1 }))
      const { status } = yield* Nightshift.send(port, { path: "/dies" })

      assert.strictEqual(refused.status, 400)
      assert.strictEqual(status, 500)
      assert.strictEqual(causes.length, 1)
      assert.include(causes[0] ?? "", "zanzibar")
    })
  )
})
