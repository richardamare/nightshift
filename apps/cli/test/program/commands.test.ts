import * as BunServices from "@effect/platform-bun/BunServices"
import { assert, layer } from "@effect/vitest"
import * as Effect from "effect/Effect"
import * as Option from "effect/Option"
import type * as Net from "node:net"
import * as Client from "@/client/Client.ts"
import * as Nightshift from "./nightshift.ts"

const brief = "# Goal\nExport invoices.\n# Done when\nThe file opens."

const noSection = (section: string) =>
  `The brief has no "${section}" section. Put "# ${section}" alone on its own line, with the text under it.`

const emptyGoal = `The "Goal" section is empty. Write its text on the lines under the heading.`

const blank = "The message is empty. Write its text and send it again."

const unreadable = "The file cannot be read, so check its path."

const notUtf8 = "The text is not valid UTF-8, so it cannot be kept unchanged: save it as UTF-8 and send it again."

const stdinUnreadable = "Standard input cannot be read, so pipe the text into it or redirect a file into it."

const replacedBytes =
  "The argument holds U+FFFD, which takes the place of bytes that are not UTF-8, so send the text with --file."

const notAnId = `That is not the id of a run, so look for it with "nightshift run list".`

const oneOfTwo = "Give the message either as a text or with --file, one of the two."

/** Answers a request as another program would. */
const answering = (socket: Net.Socket) => socket.end(Nightshift.answer("200 OK", "text/plain", "hello"))

/**
 * A server of the test's own, and the commands that are sent to it. The data folder of the commands cannot be made, so
 * a command that opened the database would fail.
 */
const serving = Effect.gen(function* () {
  const { env } = yield* Nightshift.settings
  yield* Nightshift.start({ env })
  const sending = { ...env, NIGHTSHIFT_HOME: "/dev/null/data" }
  const run = (args: ReadonlyArray<string>, input?: Uint8Array) => Nightshift.run(sending, args, input)
  const fails = (args: ReadonlyArray<string>, sentence: string, input?: Uint8Array) =>
    Nightshift.fails(sending, args, sentence, input)
  return { env: sending, run, fails }
})

/** The times that stand in an output, each written as the server writes a time. */
const times = (output: string) => output.match(/\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z/g) ?? []

layer(BunServices.layer)("nightshift run", (it) => {
  it.effect(
    "makes runs, adds messages and gives each back byte for byte",
    () =>
      Effect.gen(function* () {
        const { run } = yield* serving
        const { write } = yield* Nightshift.files
        // A byte order mark, Windows line endings, accents, a code block and no final newline.
        const first = "\uFEFF# Goal\r\nPřehled účtů 🧾\r\n\r\n```\r\n  code\r\n```\r\n# Done when\r\nno final newline"
        // Longer than a pipe holds, so all of it has to be written before the program ends.
        const second = `${brief}\n\n${"x".repeat(1_000_000)}\n`
        // U+FFFD that stands in a file or in standard input is a character like any other.
        const fromFile = "\uFEFFfrom a file\r\nwith \uFFFD and no final newline"
        const fromInput = "  from standard input \uFFFD\n"

        assert.deepStrictEqual(yield* run(["run", "list"]), Nightshift.printed("No runs yet.\n"))
        assert.deepStrictEqual(
          yield* run(["run", "create", yield* write("first.md", first)]),
          Nightshift.printed("1\n")
        )
        assert.deepStrictEqual(yield* run(["run", "show", "1"]), Nightshift.printed(first))
        const alone = yield* run(["run", "list"])
        assert.deepStrictEqual(alone, Nightshift.printed(`1  ${times(alone.stdout)[0]}  Přehled účtů 🧾\n`))

        assert.deepStrictEqual(
          yield* run(["run", "create", yield* write("second.md", second)]),
          Nightshift.printed("2\n")
        )
        assert.deepStrictEqual(yield* run(["run", "show", "2"]), Nightshift.printed(second))
        const both = yield* run(["run", "list"])
        const [newer, older] = times(both.stdout)
        assert.deepStrictEqual(
          both,
          Nightshift.printed(`2  ${newer}  Export invoices.\n1  ${older}  Přehled účtů 🧾\n`)
        )

        const file = yield* write("message.txt", fromFile)
        const saved = Nightshift.printed("Saved.\n")
        assert.deepStrictEqual(yield* run(["run", "message", "1", "first"]), saved)
        assert.deepStrictEqual(yield* run(["run", "message", "1", "--", "--help"]), saved)
        assert.deepStrictEqual(yield* run(["run", "message", "1", "--file", file]), saved)
        assert.deepStrictEqual(yield* run(["run", "message", "1", "--file", "-"], Nightshift.bytes(fromInput)), saved)

        const shown = yield* run(["run", "show", "1"])
        const sent = ["first", "--help", fromFile, fromInput]
        const after = times(shown.stdout.slice(first.length))
        assert.strictEqual(after.length, sent.length)
        assert.deepStrictEqual(
          shown,
          Nightshift.printed(
            [first, ...sent.map((text, index) => `--- message, ${after[index]} ---\n${text}`)].join("\n")
          )
        )
      }),
    Nightshift.manyPrograms
  )

  it.effect(
    "ends quietly when what reads its output stops early",
    () =>
      Effect.gen(function* () {
        const { env, run } = yield* serving
        const { write } = yield* Nightshift.files
        // Longer than a pipe holds, as the brief and as the line of the list, so writing is not over when head is.
        const long = `# Goal\n${"x".repeat(1_000_000)}\n# Done when\ny\n`
        assert.deepStrictEqual(yield* run(["run", "create", yield* write("long.md", long)]), Nightshift.printed("1\n"))
        const head = (args: ReadonlyArray<string>) =>
          Nightshift.inShell(env, `"$@" | head -c 6; exit "\${PIPESTATUS[0]}"`, args)

        assert.deepStrictEqual(yield* head(["run", "show", "1"]), Nightshift.printed("# Goal"))
        assert.deepStrictEqual(yield* head(["run", "list"]), Nightshift.printed("1  202"))
      }),
    Nightshift.manyPrograms
  )

  it.effect(
    "refuses a brief that lacks a section or its text, and keeps nothing of it",
    () =>
      Effect.gen(function* () {
        const { run, fails } = yield* serving
        const { write } = yield* Nightshift.files
        const refused = [
          ["nothing of the two\n", `${noSection("Goal")}\n${noSection("Done when")}`],
          ["# Goal\nExport invoices.\n", noSection("Done when")],
          ["## Goal: export invoices\n## Done when\nThe file opens.\n", noSection("Goal")],
          ["## Goal (from the customer)\nExport.\n## Done when\nThe file opens.\n", noSection("Goal")],
          ["# Goal\n\n# Done when\nThe file opens.\n", emptyGoal]
        ] as const

        for (const [text, sentences] of refused) {
          yield* fails(["run", "create", yield* write("refused.md", text)], sentences)
        }
        assert.deepStrictEqual(yield* run(["run", "list"]), Nightshift.printed("No runs yet.\n"))
      }),
    Nightshift.manyPrograms
  )

  it.effect(
    "answers what it cannot do with one sentence",
    () =>
      Effect.gen(function* () {
        const { env, run, fails } = yield* serving
        const { folder, write } = yield* Nightshift.files
        assert.deepStrictEqual(
          yield* run(["run", "create", yield* write("brief.md", brief)]),
          Nightshift.printed("1\n")
        )
        const latin = yield* write("latin.md", new Uint8Array([...Nightshift.bytes(brief), 0xe8]))
        const spaces = yield* write("spaces.txt", " \n")
        const missing = `${folder}/missing.md`

        for (const [typed, sentence] of [
          ["7", "There is no run 7."],
          ["01", "There is no run 01."],
          ["abc", notAnId]
        ] as const) {
          yield* fails(["run", "show", typed], sentence)
          yield* fails(["run", "message", typed, "text"], sentence)
        }
        for (const file of [missing, folder]) {
          yield* fails(["run", "create", file], unreadable)
          yield* fails(["run", "message", "1", "--file", file], unreadable)
        }
        yield* fails(["run", "create", latin], notUtf8)
        yield* fails(["run", "message", "1", "--file", latin], notUtf8)
        yield* fails(["run", "message", "1", "--file", "-"], notUtf8, new Uint8Array([0x61, 0xff]))
        yield* fails(["run", "message", "1", ""], blank)
        yield* fails(["run", "message", "1", "  "], blank)
        yield* fails(["run", "message", "1", "--file", spaces], blank)
        yield* fails(["run", "message", "1", "--file", "-"], blank, new Uint8Array())
        // Bun puts U+FFFD in the place of the byte before the program sees the argument.
        assert.deepStrictEqual(yield* Nightshift.inShell(env, `"$@" "$(printf 'caf\\351')"`, ["run", "message", "1"]), {
          exitCode: 1,
          stdout: "",
          stderr: `${replacedBytes}\n`
        })
        // A folder as standard input, and one that is open for writing only.
        for (const line of [`"$@" < /`, `"$@" 0> /dev/null`]) {
          assert.deepStrictEqual(yield* Nightshift.inShell(env, line, ["run", "message", "1", "--file", "-"]), {
            exitCode: 1,
            stdout: "",
            stderr: `${stdinUnreadable}\n`
          })
        }
        yield* fails(["run", "message", "1"], oneOfTwo)
        yield* fails(["run", "message", "1", "text", "--file", spaces], oneOfTwo)
        assert.deepStrictEqual(yield* run(["run", "show", "1"]), Nightshift.printed(brief))
      }),
    Nightshift.manyPrograms
  )

  it.effect(
    "leaves a mistake on the command line to the help of the command",
    () =>
      Effect.gen(function* () {
        const { env } = yield* Nightshift.settings

        const { exitCode, stdout, stderr } = yield* Nightshift.run(env, ["run", "show", "1", "--bogus"])

        assert.strictEqual(exitCode, 1)
        assert.include(stdout, "USAGE\n  nightshift run show [flags] <id>")
        // All of standard error, so no sentence of ours stands in it.
        assert.strictEqual(stderr, "\nERROR\n  Unrecognized flag: --bogus in command nightshift run show\n")
      }),
    Nightshift.manyPrograms
  )

  it.effect(
    "says when no server, another program or a broken connection is on the port",
    () =>
      Effect.gen(function* () {
        const { env } = yield* Nightshift.settings
        const { write } = yield* Nightshift.files
        const create = ["run", "create", yield* write("brief.md", brief)]
        const on = (port: number) => ({ ...env, NIGHTSHIFT_PORT: String(port) })
        yield* Nightshift.fails(on(80), create, "NIGHTSHIFT_PORT must be a whole number from 1024 to 65535.")
        for (const args of [create, ["run", "message", "1", "x"], ["run", "show", "1"], ["run", "list"]]) {
          yield* Nightshift.fails(env, args, new Client.NoServer().message)
        }
        yield* Nightshift.fails(on(yield* Nightshift.listening(answering)), create, new Client.WrongAnswer().message)
        yield* Nightshift.fails(
          on(yield* Nightshift.listening((socket) => socket.destroy())),
          create,
          new Client.NoAnswer({ look: Option.some("nightshift run list") }).message
        )
      }),
    Nightshift.manyPrograms
  )

  it.effect(
    "sends nothing to a proxy that the environment names",
    () =>
      Effect.gen(function* () {
        const { env } = yield* serving
        const { write } = yield* Nightshift.files
        let asked = 0
        const port = yield* Nightshift.listening((socket) => {
          asked += 1
          socket.end("HTTP/1.1 502 Bad Gateway\r\ncontent-length: 0\r\nconnection: close\r\n\r\n")
        })
        const proxy = `http://127.0.0.1:${port}`
        const proxied = {
          ...env,
          HTTP_PROXY: proxy,
          http_proxy: proxy,
          ALL_PROXY: proxy,
          NO_PROXY: undefined,
          no_proxy: undefined
        }
        const file = yield* write("brief.md", brief)

        assert.deepStrictEqual(yield* Nightshift.run(proxied, ["run", "create", file]), Nightshift.printed("1\n"))
        assert.deepStrictEqual(
          yield* Nightshift.run(proxied, ["run", "message", "1", "x"]),
          Nightshift.printed("Saved.\n")
        )
        assert.strictEqual((yield* Nightshift.run(proxied, ["run", "show", "1"])).exitCode, 0)
        assert.strictEqual((yield* Nightshift.run(proxied, ["run", "list"])).exitCode, 0)
        assert.strictEqual(asked, 0)
      }),
    Nightshift.manyPrograms
  )
})
