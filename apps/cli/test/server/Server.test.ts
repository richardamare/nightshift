import * as BunHttpServer from "@effect/platform-bun/BunHttpServer"
import * as BunServices from "@effect/platform-bun/BunServices"
import { assert, layer } from "@effect/vitest"
import * as Effect from "effect/Effect"
import * as HttpRouter from "effect/http/HttpRouter"
import * as Layer from "effect/Layer"
import * as Logger from "effect/Logger"
import * as Server from "@/server/Server.ts"
import * as Store from "@/store/Store.ts"
import * as Nightshift from "../program/nightshift.ts"
import * as Recording from "../recording.ts"
import * as DatabaseFile from "../store/databaseFile.ts"

/** Serves the routes over this store until the scope closes, and gives the port. */
const serving = <E, R>(store: Layer.Layer<Store.Store, E, R>) =>
  Effect.gen(function* () {
    const port = yield* Nightshift.freePort
    yield* Layer.build(
      HttpRouter.serve(Server.routes(port), { disableLogger: true, disableListenLog: true }).pipe(
        Layer.provide(store),
        Layer.provide(BunHttpServer.layer({ hostname: "127.0.0.1", port }))
      )
    )
    return port
  })

const brief = "# Goal\nx\n# Done when\ny"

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
      const statuses = yield* Effect.gen(function* () {
        const port = yield* serving(broken)
        return yield* Effect.forEach(
          [
            { path: "/runs" },
            Nightshift.posting("/runs", { brief }),
            { path: "/runs/1" },
            Nightshift.posting("/runs/1/messages", { text: "x" })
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

layer(BunServices.layer)("the traces of the server", (it) => {
  it.effect("name each handler and the check of a brief, with what they worked on", () =>
    Effect.gen(function* () {
      const { tracer, attributesOf } = Recording.recording()
      const file = yield* DatabaseFile.newFile
      const text = "účty"
      const refused = "# Goal\n"

      yield* Effect.gen(function* () {
        const port = yield* serving(DatabaseFile.store(file))
        for (const request of [
          Nightshift.posting("/runs", { brief }),
          Nightshift.posting("/runs", { brief: refused }),
          Nightshift.posting("/runs/1/messages", { text }),
          { path: "/runs/1" },
          { path: "/runs" }
        ]) {
          yield* Nightshift.send(port, request)
        }
      }).pipe(Effect.scoped, Effect.withTracer(tracer))

      assert.deepStrictEqual(attributesOf("Server.create"), [
        { byteSize: brief.length, runId: 1 },
        { byteSize: refused.length, sections: ["Goal", "Done when"] }
      ])
      assert.strictEqual(attributesOf("Brief.accept").length, 2)
      assert.deepStrictEqual(attributesOf("Server.addMessage"), [{ byteSize: 6, runId: 1 }])
      assert.deepStrictEqual(attributesOf("Server.show"), [{ runId: 1, messageCount: 1 }])
      assert.strictEqual(attributesOf("Server.list").length, 1)
    })
  )
})
