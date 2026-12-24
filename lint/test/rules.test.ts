/**
 * Runs the real tools, with the repository's own configuration, over the examples in lint/fixtures. Each refused line of
 * the code examples names its rule in a comment, so a rule that reports less or more than the examples say fails the
 * test.
 */
import * as BunServices from "@effect/platform-bun/BunServices"
import { assert, layer } from "@effect/vitest"
import * as Context from "effect/Context"
import * as Effect from "effect/Effect"
import * as FileSystem from "effect/FileSystem"
import * as Layer from "effect/Layer"
import * as Path from "effect/Path"
import * as Schema from "effect/Schema"
import * as Repository from "../repository.ts"

/** What the code examples are checked with, at the same paths as in the repository. */
const configuration = [
  ".claude/hooks",
  ".gitignore",
  ".oxlintrc.json",
  "apps/cli/package.json",
  "apps/cli/src/lib",
  "apps/cli/tsconfig.json",
  "bunfig.toml",
  "commitlint.config.ts",
  "lint/directives.ts",
  "lint/plugin.ts",
  "lint/repository.ts",
  "lint/rules",
  "package.json",
  "tsconfig.json",
  "vitest.config.ts"
]

const decodeScripts = Schema.decodeUnknownEffect(
  Schema.fromJsonString(Schema.Struct({ scripts: Schema.Struct({ lint: Schema.String, typecheck: Schema.String }) }))
)

const decodeOxlint = Schema.decodeUnknownEffect(
  Schema.fromJsonString(
    Schema.Struct({
      diagnostics: Schema.Array(
        Schema.Struct({
          code: Schema.optionalKey(Schema.String),
          message: Schema.String,
          severity: Schema.String,
          filename: Schema.String,
          labels: Schema.Array(Schema.Struct({ span: Schema.Struct({ line: Schema.Int }) }))
        })
      )
    })
  )
)

const Names = Schema.Array(Schema.Struct({ name: Schema.String }))
const decodeKnip = Schema.decodeUnknownEffect(
  Schema.fromJsonString(
    Schema.Struct({
      issues: Schema.Array(
        Schema.Struct({
          file: Schema.String,
          files: Names,
          dependencies: Names,
          devDependencies: Names,
          exports: Names,
          types: Names
        })
      )
    })
  )
)

/** A temporary copy of parts of the repository with examples laid over it and the installed packages linked in. */
const makeTree = (root: string, parts: ReadonlyArray<string>, examples: string) =>
  Effect.gen(function* () {
    const fileSystem = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const folder = yield* fileSystem.makeTempDirectoryScoped({ prefix: "nightshift-rules-" })
    for (const part of parts) {
      yield* fileSystem.makeDirectory(path.dirname(path.join(folder, part)), { recursive: true })
      yield* fileSystem.copy(path.join(root, part), path.join(folder, part))
    }
    yield* fileSystem.copy(path.join(root, "lint/fixtures", examples), folder, { overwrite: true })
    for (const modules of ["node_modules", "apps/cli/node_modules"]) {
      yield* fileSystem.symlink(path.join(root, modules), path.join(folder, modules))
    }
    yield* Repository.run(folder, ["git", "init", "--quiet"])
    return folder
  })

/** The diagnostics the comments of the code examples ask for, and the names of the examples that ask for none. */
const readExamples = (folder: string) =>
  Effect.gen(function* () {
    const fileSystem = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const files = (yield* fileSystem.readDirectory(folder, { recursive: true })).filter(Repository.isCode)
    return yield* Effect.forEach(files, (file) =>
      Effect.gen(function* () {
        const lines = (yield* fileSystem.readFileString(path.join(folder, file))).split("\n")
        const expected = lines.flatMap((text, index) => {
          const [, next, codes = ""] = /\/\/ expect(-next-line)?: (.+)$/.exec(text) ?? []
          const line = next === undefined ? index + 1 : index + 2
          return codes === "" ? [] : codes.split(", ").map((code) => `${file}:${line} ${code}`)
        })
        return { file, expected }
      })
    )
  })

/** A script can be more than one command, and each runs with the script's own arguments. */
const commandsOf = (script: string) => script.split(" && ").map((command) => command.split(" "))

const distinct = (lines: ReadonlyArray<string>): ReadonlyArray<string> => [...new Set(lines)].toSorted()

const runTools = Effect.gen(function* () {
  const fileSystem = yield* FileSystem.FileSystem
  const path = yield* Path.Path
  const root = path.join(path.dirname(yield* path.fromFileUrl(new URL(import.meta.url))), "../..")

  const code = yield* makeTree(root, configuration, "code")
  const { scripts } = yield* decodeScripts(yield* fileSystem.readFileString(path.join(code, "package.json")))
  // The lint script is oxlint and then the check of disable comments.
  const [oxlintCommand = [], directivesCommand = []] = commandsOf(scripts.lint)
  const oxlintJson = ["bun", "run", ...oxlintCommand, "--format", "json"]

  // The real tree is clean, so it is the accepted example of the unused check.
  const unused = yield* makeTree(root, yield* Repository.files(root), "unused")

  const [oxlint, directives, typechecks, knip, warningOnly] = yield* Effect.all(
    [
      Repository.run(code, oxlintJson),
      Repository.run(code, directivesCommand),
      // The typecheck script checks one project after another. Each runs here, also after one that failed.
      Effect.forEach(commandsOf(scripts.typecheck), (command) =>
        Repository.run(code, ["bun", "run", ...command, "--pretty", "false"])
      ),
      Repository.run(unused, ["bun", "run", "unused", "--reporter", "json"]),
      // The same command over one example that only has a warning.
      Repository.run(
        code,
        oxlintJson.map((argument) => (argument === "." ? "apps/cli/src/unneeded-disable.refused.ts" : argument))
      )
    ],
    { concurrency: 2 }
  )

  const linted = (yield* decodeOxlint(oxlint.stdout)).diagnostics.map(
    ({ code: rule, message, filename, labels }) =>
      // oxlint gives an unneeded disable comment no rule code.
      `${filename}:${labels[0]?.span.line} ${rule ?? (message.startsWith("Unused") ? "unused-disable" : message)}`
  )
  const checked = [...directives.stderr.matchAll(/^(.+?):(\d+): /gm)].map(
    ([, file, line]) => `${file}:${line} directive`
  )
  const typed = [
    ...typechecks
      .map(({ stdout }) => stdout)
      .join("")
      .matchAll(/^(.+?)\((\d+),\d+\): \w+ (TS\d+):/gm)
  ].map(([, file, line, rule]) => `${file}:${line} ${rule}`)
  const unusedFound = (yield* decodeKnip(knip.stdout)).issues.flatMap((issue) =>
    (["files", "dependencies", "devDependencies", "exports", "types"] as const).flatMap((kind) =>
      issue[kind].map(({ name }) => `${kind} ${issue.file} ${name}`)
    )
  )

  return {
    examples: yield* readExamples(path.join(root, "lint/fixtures/code")),
    reported: distinct([...linted, ...checked, ...typed]),
    unused: distinct(unusedFound),
    exitCodes: {
      oxlint: oxlint.exitCode,
      directives: directives.exitCode,
      typecheck: typechecks.map(({ exitCode }) => exitCode),
      knip: knip.exitCode
    },
    warningOnly: {
      exitCode: warningOnly.exitCode,
      severities: (yield* decodeOxlint(warningOnly.stdout)).diagnostics.map(({ severity }) => severity)
    }
  }
})

class Tools extends Context.Service<Tools, Effect.Success<typeof runTools>>()("nightshift/lint/Tools") {}

const tools = Layer.effect(Tools, runTools).pipe(Layer.provide(BunServices.layer))

layer(tools, { timeout: "50 seconds" })("the code rules", (it) => {
  it.effect("report each refused line under its rule, and nothing else", () =>
    Effect.gen(function* () {
      const { examples, reported } = yield* Tools
      // Accepted examples ask for nothing, so this also fails on a type that does not resolve in one of them.
      assert.deepStrictEqual(reported, distinct(examples.flatMap(({ expected }) => expected)))
    })
  )

  it.effect("have a refused or an accepted example in every file", () =>
    Effect.gen(function* () {
      const { examples } = yield* Tools
      const mislabelled = examples.filter(
        ({ file, expected }) => !file.includes(expected.length > 0 ? ".refused." : ".accepted.")
      )
      assert.deepStrictEqual(mislabelled, [])
    })
  )

  it.effect("report each unused export, type, file and dependency", () =>
    Effect.gen(function* () {
      const { unused } = yield* Tools
      assert.deepStrictEqual(unused, [
        "dependencies apps/refused-dependency/package.json effect",
        "exports apps/cli/src/exports.refused.ts unused",
        "files apps/cli/src/file.refused.ts apps/cli/src/file.refused.ts",
        "types apps/cli/src/exports.refused.ts Unused"
      ])
    })
  )

  it.effect("fail the run of every tool", () =>
    Effect.gen(function* () {
      const { exitCodes, warningOnly } = yield* Tools
      assert.deepStrictEqual(exitCodes, { oxlint: 1, directives: 1, typecheck: [2, 2], knip: 1 })
      assert.deepStrictEqual(warningOnly, { exitCode: 1, severities: ["warning"] })
    })
  )
})
