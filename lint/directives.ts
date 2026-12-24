/**
 * Refuses what would switch a check off unexplained, in every code file that Git tracks or would track: a disable
 * comment of oxlint that does not name its rules and give a reason, every comment that turns the type check off for its
 * file, and every Effect diagnostics directive. It runs apart from oxlint, because one blanket disable comment silences
 * every rule of oxlint in its file, a rule about such comments included.
 */
import * as BunRuntime from "@effect/platform-bun/BunRuntime"
import * as BunServices from "@effect/platform-bun/BunServices"
import * as Console from "effect/Console"
import * as Data from "effect/Data"
import * as Effect from "effect/Effect"
import * as FileSystem from "effect/FileSystem"
import * as Runtime from "effect/Runtime"
import * as OxcParser from "oxc-parser"
import * as Repository from "./repository.ts"

/**
 * The Effect type check obeys this text wherever it stands, in a string as much as in a comment. The @ is escaped, so
 * that this file does not hold the text.
 */
const effectDirective = "\u0040effect-diagnostics"

/** The only form of disable comment that is accepted: the rules it switches off, ` -- ` and the reason. */
const namedAndReasoned = /^oxlint-disable(?:-next-line|-line)?\s+[@a-z][\w@/-]*(?:\s*,\s*[@a-z][\w@/-]*)*\s+--\s+\S/

/**
 * The text of a line comment that the compiler reads as the switch for its whole file: after two or three slashes, in
 * any letter case. oxlint's ban-ts-comment does not report every such spelling.
 */
const typeCheckSwitch = /^\/?\s*@ts-nocheck/i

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
  const typesOff = comments
    .filter((comment) => comment.type === "Line" && typeCheckSwitch.test(comment.value))
    .map((comment) => ({
      line: lineAt(comment.start),
      message: "@ts-nocheck switches the type check off; fix the code instead"
    }))
  const effectOff = source
    .split("\n")
    .flatMap((text, index) =>
      text.includes(effectDirective)
        ? [{ line: index + 1, message: `${effectDirective} switches Effect checks off; fix the code instead` }]
        : []
    )

  return [...unparsed, ...unexplained, ...typesOff, ...effectOff]
}

/** Ends the program with exit code 1 after the problems are printed, without a report of the error itself. */
class Refused extends Data.TaggedError("Refused") {
  override readonly [Runtime.errorReported] = false
}

const program = Effect.gen(function* () {
  const fileSystem = yield* FileSystem.FileSystem
  const code = (yield* Repository.files(".")).filter((file) => /\.[cm]?[jt]sx?$/.test(file))
  const found = yield* Effect.forEach(code, (file) =>
    Effect.map(fileSystem.readFileString(file), (source) =>
      check(file, source).map(({ line, message }) => `${file}:${line}: ${message}`)
    )
  )
  const problems = found.flat()
  return yield* problems.length === 0
    ? Effect.void
    : Console.error(problems.join("\n")).pipe(Effect.andThen(Effect.fail(new Refused())))
})

program.pipe(Effect.provide(BunServices.layer), BunRuntime.runMain)
