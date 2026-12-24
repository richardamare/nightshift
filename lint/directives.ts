/**
 * Refuses the comments that would switch a check off without saying which one and why, in every code file that Git
 * tracks or would track. It runs apart from oxlint, because one blanket disable comment silences every rule of oxlint in
 * its file, a rule about such comments included.
 */
import * as BunRuntime from "@effect/platform-bun/BunRuntime"
import * as BunServices from "@effect/platform-bun/BunServices"
import * as Console from "effect/Console"
import * as Data from "effect/Data"
import * as Effect from "effect/Effect"
import * as FileSystem from "effect/FileSystem"
import * as ChildProcess from "effect/process/ChildProcess"
import * as Runtime from "effect/Runtime"
import * as Stream from "effect/Stream"
import * as OxcParser from "oxc-parser"

/**
 * The Effect type check obeys this text wherever it stands, in a string as much as in a comment. The @ is escaped, so
 * that this file does not hold the text.
 */
const effectDirective = "\u0040effect-diagnostics"

/** The only form of disable comment that is accepted: the rules it switches off, ` -- ` and the reason. */
const namedAndReasoned = /^oxlint-disable(?:-next-line|-line)?\s+[@a-z][\w@/-]*(?:\s*,\s*[@a-z][\w@/-]*)*\s+--\s+\S/

/** White space around a comment's text as oxlint sees it, which includes the next-line character U+0085. */
const surroundingSpace = /^[\s\u0085]+|[\s\u0085]+$/g

type Problem = { readonly line: number; readonly message: string }

const check = (file: string, source: string): ReadonlyArray<Problem> => {
  const lineAt = (offset: number): number => source.slice(0, offset).split("\n").length
  const { comments, errors } = OxcParser.parseSync(file, source)

  const unparsed = errors.slice(0, 1).map((error) => ({
    line: lineAt(error.labels[0]?.start ?? 0),
    message: `cannot be parsed: ${error.message}`
  }))
  const unexplained = comments
    .filter((comment) => {
      const text = comment.value.replace(surroundingSpace, "")
      return text.startsWith("oxlint-disable") && !namedAndReasoned.test(text)
    })
    .map((comment) => ({
      line: lineAt(comment.start),
      message: "a disable comment names its rules and gives the reason: oxlint-disable-next-line <rule> -- <reason>"
    }))
  const effectOff = source
    .split("\n")
    .flatMap((text, index) =>
      text.includes(effectDirective)
        ? [{ line: index + 1, message: `${effectDirective} switches Effect checks off; fix the code instead` }]
        : []
    )

  return [...unparsed, ...unexplained, ...effectOff]
}

class GitFailed extends Data.TaggedError("GitFailed")<{ readonly exitCode: number }> {}

/** Ends the program with exit code 1 after the problems are printed, without a report of the error itself. */
class Refused extends Data.TaggedError("Refused") {
  override readonly [Runtime.errorReported] = false
}

const codeFiles = Effect.gen(function* () {
  const git = yield* ChildProcess.make("git", ["ls-files", "-z", "--cached", "--others", "--exclude-standard"], {
    stderr: "inherit"
  })
  const [listed, exitCode] = yield* Effect.all([Stream.mkString(Stream.decodeText(git.stdout)), git.exitCode], {
    concurrency: "unbounded"
  })
  if (exitCode !== 0) return yield* new GitFailed({ exitCode })
  // The examples in lint/fixtures hold refused comments on purpose.
  return listed.split("\0").filter((file) => /\.[cm]?[jt]sx?$/.test(file) && !file.startsWith("lint/fixtures/"))
})

const program = Effect.gen(function* () {
  const fileSystem = yield* FileSystem.FileSystem
  const files = yield* codeFiles
  const found = yield* Effect.forEach(files, (file) =>
    Effect.gen(function* () {
      // Git still lists a file that was deleted and not yet staged.
      if (!(yield* fileSystem.exists(file))) return []
      const source = yield* fileSystem.readFileString(file)
      return check(file, source).map(({ line, message }) => `${file}:${line}: ${message}`)
    })
  )
  const problems = found.flat()
  return yield* problems.length === 0
    ? Effect.void
    : Console.error(problems.join("\n")).pipe(Effect.andThen(Effect.fail(new Refused())))
})

program.pipe(Effect.scoped, Effect.provide(BunServices.layer), BunRuntime.runMain)
