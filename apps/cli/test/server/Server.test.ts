import * as BunHttpServer from "@effect/platform-bun/BunHttpServer"
import * as BunServices from "@effect/platform-bun/BunServices"
import { assert, layer } from "@effect/vitest"
import * as Effect from "effect/Effect"
import * as HttpRouter from "effect/http/HttpRouter"
import * as Layer from "effect/Layer"
import * as Logger from "effect/Logger"
import * as Server from "../../src/server/Server.ts"
import * as Store from "../../src/store/Store.ts"
import * as Nightshift from "../program/nightshift.ts"

/** A word that only the defect holds. */
const marker = "zanzibar"

const dies = Effect.die(new Error(marker))

/** A store with a defect in every operation, which the real one has no way to have on purpose. */
const broken = Layer.succeed(Store.Store, {
  create: () => dies,
  addMessage: () => dies,
  show: () => dies,
  list: dies
})

layer(BunServices.layer)("a handler with a defect", (it) => {
  it.effect("answers 500 and logs one line that says nothing of it", () =>
    Effect.gen(function* () {
      const logged: Array<unknown> = []
      const logger = Logger.make((entry) => {
        logged.push([entry.message, entry.cause.reasons])
      })
      const port = yield* Nightshift.freePort

      const statuses = yield* Effect.gen(function* () {
        yield* Layer.build(
          HttpRouter.serve(Server.routes(port), { disableLogger: true, disableListenLog: true }).pipe(
            Layer.provide(broken),
            Layer.provide(BunHttpServer.layer({ hostname: "127.0.0.1", port }))
          )
        )
        const brief = JSON.stringify({ brief: "# Goal\nx\n# Done when\ny" })
        return yield* Effect.forEach(
          [
            { path: "/runs" },
            { path: "/runs", method: "POST", body: brief },
            { path: "/runs/1" },
            { path: "/runs/1/messages", method: "POST", body: JSON.stringify({ text: "x" }) }
          ],
          (request) => Nightshift.send(port, request)
        )
      }).pipe(Effect.scoped, Effect.provide(Logger.layer([logger])))

      assert.deepStrictEqual(
        statuses.map(({ status, body }) => [status, body]),
        [
          [500, ""],
          [500, ""],
          [500, ""],
          [500, ""]
        ]
      )
      const line = [["A request failed for a reason nobody foresaw."], []]
      assert.deepStrictEqual(logged, [line, line, line, line])
    })
  )
})
