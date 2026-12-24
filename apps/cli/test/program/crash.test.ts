/** Nothing the server said it saved is lost when it is killed, and it says nothing is saved that it could not save. */
import * as BunServices from "@effect/platform-bun/BunServices"
import { assert, layer } from "@effect/vitest"
import * as Effect from "effect/Effect"
import * as Fiber from "effect/Fiber"
import * as TestClock from "effect/testing/TestClock"
import * as Api from "@/api/Api.ts"
import * as Database from "@/store/Database.ts"
import * as DatabaseFile from "../store/databaseFile.ts"
import * as Nightshift from "./nightshift.ts"

const brief = "# Goal\nPřehled účtů\n# Done when\nThe file opens, with no final newline."

/** How long after the first saved message of a round the server is killed, in milliseconds. One round for each. */
const killedAfter = [5, 60, 115, 170, 225]

/** A server of the test's own with one run, and the commands that are sent to it. */
const serving = Effect.gen(function* () {
  const { home, env } = yield* Nightshift.settings
  const { write } = yield* Nightshift.files
  const start = Nightshift.start({ env })
  const server = yield* start
  const run = (args: ReadonlyArray<string>) => Nightshift.run(env, args)
  assert.deepStrictEqual(yield* run(["run", "create", yield* write("brief.md", brief)]), Nightshift.printed("1\n"))
  return { server, start, run, file: yield* Database.fileIn(home) }
})

layer(BunServices.layer)("a server that is killed", (it) => {
  it.effect(
    "keeps every message it said it saved, however often it is killed",
    () =>
      Effect.gen(function* () {
        const served = yield* serving
        const { start, run } = served
        let server = served.server
        const sent: Array<string> = []
        const saved: Array<string> = []
        /** Sends the next numbered message and says whether the command said it saved it. */
        const send = Effect.gen(function* () {
          const text = `message ${sent.length + 1}`
          sent.push(text)
          const { exitCode } = yield* run(["run", "message", "1", text])
          if (exitCode === 0) saved.push(text)
          return exitCode === 0
        })

        for (const delay of killedAfter) {
          assert.isTrue(yield* send)
          const killing = yield* TestClock.withLive(Effect.sleep(delay)).pipe(
            Effect.andThen(server.kill),
            Effect.forkChild
          )
          // One message after another, until a command fails.
          while (yield* send) {}
          yield* Fiber.join(killing)
          server = yield* start
        }

        const shown = yield* run(["run", "show", "1"])
        assert.strictEqual(shown.exitCode, 0)
        const [first, ...kept] = Nightshift.shownParts(shown.stdout)
        assert.strictEqual(first, brief)
        // Each kept message was sent, stands there once and in the order of sending.
        assert.deepStrictEqual(
          kept,
          sent.filter((text) => kept.includes(text))
        )
        assert.deepStrictEqual(
          saved.filter((text) => !kept.includes(text)),
          []
        )
      }),
    Nightshift.manyPrograms
  )

  it.effect(
    "saves nothing, and says so, when its database stays locked longer than it waits",
    () =>
      Effect.gen(function* () {
        const { run, file } = yield* serving

        // The lock is given up only after the command has ended.
        const refused = yield* DatabaseFile.locked(file, run(["run", "message", "1", "too long"]))

        assert.deepStrictEqual(refused, { exitCode: 1, stdout: "", stderr: `${new Api.StoreFailed().message}\n` })
        assert.deepStrictEqual(yield* run(["run", "show", "1"]), Nightshift.printed(brief))
      }),
    Nightshift.manyPrograms
  )

  it.effect(
    "saves a message once when its database is unlocked in time",
    () =>
      Effect.gen(function* () {
        const { run, file } = yield* serving

        const sending = yield* DatabaseFile.locked(
          file,
          Effect.gen(function* () {
            const command = yield* Effect.forkScoped(run(["run", "message", "1", "waited"]))
            yield* TestClock.withLive(Effect.sleep("2 seconds"))
            // No answer while the message cannot be saved.
            assert.isUndefined(command.pollUnsafe())
            return command
          })
        )

        assert.deepStrictEqual(yield* Fiber.join(sending), Nightshift.printed("Saved.\n"))
        const [first, ...kept] = Nightshift.shownParts((yield* run(["run", "show", "1"])).stdout)
        assert.strictEqual(first, brief)
        assert.deepStrictEqual(kept, ["waited"])
      }),
    Nightshift.manyPrograms
  )
})
