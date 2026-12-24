import * as BunServices from "@effect/platform-bun/BunServices"
import { assert, layer } from "@effect/vitest"
import * as Effect from "effect/Effect"
import * as Nightshift from "./nightshift.ts"

// Each text has a byte order mark, accents, a code block with headings in it, Windows line endings and no final newline.
const brief =
  "\uFEFF# Goal\r\nPřehled účtů 🧾\r\n\r\n```md\r\n# Done when\r\n## Goal\r\n```\r\n\r\n# Done when\r\nbez konce řádku"

const message = "\uFEFFŽluťoučký kůň\r\n\r\n```md\r\n# Goal\r\n## Done when\r\n```\r\nbez konce řádku"

layer(BunServices.layer)("a text sent with the commands", (it) => {
  it.effect(
    "comes back byte for byte, sent from a file and through standard input",
    () =>
      Effect.gen(function* () {
        const { env } = yield* Nightshift.settings
        yield* Nightshift.start({ env })
        const { write } = yield* Nightshift.files
        const briefFile = yield* write("brief.md", brief)
        const messageFile = yield* write("message.md", message)
        const run = (args: ReadonlyArray<string>) => Nightshift.run(env, args)
        // Through a pipe, so the program reads what another program writes to it.
        const piped = (args: ReadonlyArray<string>, text: string) =>
          Nightshift.inShell(env, `cat | "$@"`, args, Nightshift.bytes(text))

        assert.deepStrictEqual(yield* run(["run", "create", briefFile]), Nightshift.printed("1\n"))
        // `run create` takes a file, and standard input is one under this name.
        assert.deepStrictEqual(yield* piped(["run", "create", "/dev/stdin"], brief), Nightshift.printed("2\n"))
        for (const id of ["1", "2"]) {
          assert.deepStrictEqual(
            yield* run(["run", "message", id, "--file", messageFile]),
            Nightshift.printed("Saved.\n")
          )
          assert.deepStrictEqual(
            yield* piped(["run", "message", id, "--file", "-"], message),
            Nightshift.printed("Saved.\n")
          )

          const shown = yield* run(["run", "show", id])
          assert.strictEqual(shown.exitCode, 0)
          assert.deepStrictEqual(Nightshift.shownParts(shown.stdout), [brief, message, message])
        }
      }),
    Nightshift.manyPrograms
  )
})
