import * as BunServices from "@effect/platform-bun/BunServices"
import { assert, layer } from "@effect/vitest"
import * as Effect from "effect/Effect"
import * as Repository from "../../../../lint/repository.ts"
import * as Nightshift from "./nightshift.ts"

layer(BunServices.layer)("the nightshift program", (it) => {
  it.effect("prints its help, alone or asked for it, and its version", () =>
    Effect.gen(function* () {
      const folder = yield* Nightshift.newFolder
      const main = yield* Nightshift.main

      for (const args of [[], ["--help"]]) {
        const help = yield* Repository.run(folder, [main, ...args])
        assert.strictEqual(help.exitCode, 0, help.stderr)
        assert.include(help.stdout, "nightshift <subcommand>")
        assert.include(help.stdout, "serve")
        assert.include(help.stdout, "run")
      }
      // The help of a message says how a text that starts with a dash and a long one are sent.
      const message = yield* Repository.run(folder, [main, "run", "message", "--help"])
      assert.include(message.stdout, "Put -- before one that starts with a dash")
      assert.include(message.stdout, "with --file")
      const version = yield* Repository.run(folder, [main, "--version"])
      assert.strictEqual(version.exitCode, 0, version.stderr)
      assert.include(version.stdout, "0.0.0")
    })
  )

  it.effect("is tested on Bun", () =>
    Effect.sync(() => {
      assert.isDefined(process.versions.bun)
    })
  )
})
