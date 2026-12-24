import * as BunServices from "@effect/platform-bun/BunServices"
import { assert, layer } from "@effect/vitest"
import * as Array from "effect/Array"
import * as Effect from "effect/Effect"
import * as Fiber from "effect/Fiber"
import * as Layer from "effect/Layer"
import * as TestClock from "effect/testing/TestClock"
import * as Schema from "@/lib/Schema.ts"
import * as Database from "@/store/Database.ts"
import * as DatabaseFile from "../store/databaseFile.ts"
import * as Nightshift from "./nightshift.ts"

/** The settings of two servers that keep their data in one folder, each on a port of its own, and the file in it. */
const pair = Effect.gen(function* () {
  const { port, home, env } = yield* Nightshift.settings
  const other = yield* Nightshift.freePort
  return {
    file: yield* Database.fileIn(home),
    envs: [env, { ...env, NIGHTSHIFT_PORT: String(other) }] as const,
    ports: [port, other] as const
  }
})

const brief = "# Goal\nExport invoices.\n# Done when\nThe file opens."

/** How many runs are made, and then how many messages are added to the first one. */
const saves = Array.range(1, 40)

const asTexts = Schema.decodeUnknownEffect(
  Schema.fromJsonString(Schema.Struct({ messages: Schema.Array(Schema.Struct({ text: Schema.String })) }))
)

layer(BunServices.layer)("two servers on one data folder", (it) => {
  it.effect(
    "both start on a database that lacks its migrations",
    () =>
      Effect.gen(function* () {
        const { file, envs } = yield* pair
        // An opened database without what the migrations made, and with no record of them.
        yield* Effect.scoped(Layer.build(Database.layer(file)))
        yield* DatabaseFile.query(file, "DROP TABLE events")
        yield* DatabaseFile.query(file, "DELETE FROM __drizzle_migrations")

        // Both reach their migrations while the lock is held, so neither has applied one when the other gets there.
        const starting = yield* DatabaseFile.locked(
          file,
          Effect.gen(function* () {
            const servers = yield* Effect.forEach(envs, (env) => Effect.forkScoped(Nightshift.start({ env })))
            yield* TestClock.withLive(Effect.sleep("2 seconds"))
            return servers
          })
        )

        // A server that did not start is a defect here.
        yield* Effect.forEach(starting, Fiber.join)
      }),
    Nightshift.manyPrograms
  )

  it.effect(
    "both save at once, without a lost message or an id given twice",
    () =>
      Effect.gen(function* () {
        const { envs, ports } = yield* pair
        yield* Effect.forEach(envs, (env) => Nightshift.start({ env }))
        /** Sends the requests at once, to the two servers in turn. */
        const atOnce = (requests: ReadonlyArray<Nightshift.Request>) =>
          Effect.forEach(
            requests,
            (request, index) => Nightshift.send(index % 2 === 0 ? ports[0] : ports[1], request),
            {
              concurrency: "unbounded"
            }
          )

        const created = yield* atOnce(saves.map(() => Nightshift.posting("/runs", { brief })))
        assert.sameDeepMembers(
          created,
          saves.map((id) => ({ status: 201, body: `{"id":${id}}` }))
        )

        const texts = saves.map((number) => `message ${number}`)
        const added = yield* atOnce(texts.map((text) => Nightshift.posting("/runs/1/messages", { text })))
        assert.deepStrictEqual(
          added,
          texts.map(() => ({ status: 201, body: "" }))
        )
        const { messages } = yield* asTexts((yield* Nightshift.send(ports[0], { path: "/runs/1" })).body)
        assert.sameMembers(
          messages.map(({ text }) => text),
          texts
        )
      }),
    Nightshift.manyPrograms
  )
})
