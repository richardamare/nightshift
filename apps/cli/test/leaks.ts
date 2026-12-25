/** What must not be sent, the search for it in what was received, and a way to make the real program fail with it. */
import * as Effect from "effect/Effect"
import * as FileSystem from "effect/FileSystem"
import * as Path from "effect/Path"
import * as Os from "node:os"

/** A word that is in every text and in the path of every file that is given to the program. */
export const marker = "zanzibar"

// A name is looked for as a word: a user can be called `node`, which `nodejs` holds.
const asWord = (name: string) => new RegExp(`(?<![a-z0-9])${RegExp.escape(name)}(?![a-z0-9])`, "i")

/** The marker, and every path and name of this computer and of this run of the tests. */
export const secrets = Effect.gen(function* () {
  const path = yield* Path.Path
  const repository = yield* path.fromFileUrl(new URL("../../..", import.meta.url))
  const temporary = Os.tmpdir()
  return [
    marker,
    temporary.replace(/\/$/, ""),
    repository.replace(/\/$/, ""),
    Os.homedir(),
    ...[Os.hostname(), Os.hostname().split(".")[0] ?? "", Os.userInfo().username]
      .filter((name) => name !== "")
      .map(asWord)
  ]
})

/** Each secret that a text of those received holds, whatever its case, with a part of the text around it. */
export const containing = (received: ReadonlyArray<string>, looked: ReadonlyArray<string | RegExp>) =>
  looked.flatMap((secret) =>
    received.flatMap((text) => {
      const at = text.search(typeof secret === "string" ? new RegExp(RegExp.escape(secret), "i") : secret)
      return at === -1 ? [] : [[String(secret), text.slice(Math.max(0, at - 100), at + 100)]]
    })
  )

/** The entries of the failures.log in this data folder, each with the id of its trace, or an empty one. */
export const failures = Effect.fnUntraced(function* (home: string) {
  const fileSystem = yield* FileSystem.FileSystem
  const path = yield* Path.Path
  const log = yield* fileSystem.readFileString(path.join(home, "failures.log"))
  return log.split(/^(?=\d{4}-)/m).map((text) => ({ text, trace: /  trace ([0-9a-f]{32})\n/.exec(text)?.[1] ?? "" }))
})

/**
 * A module for Bun's `--preload`, which gives the program a defect in the check of a brief whose line holds `explode`.
 * The message of the defect holds the marker and the folder the program runs in.
 */
export const defectInTheCheckOfABrief = `
import * as Marked from ${JSON.stringify(Bun.resolveSync("marked", new URL("../src", import.meta.url).pathname))}
const { hr } = Marked.Lexer.rules.block.normal
const test = hr.test.bind(hr)
hr.test = (line) => {
  if (line.includes("explode")) throw new Error("${marker}: the check of a brief, in " + process.cwd())
  return test(line)
}
`
