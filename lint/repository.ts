/** What the check of disable comments and the tests that start programs share. */
import * as Data from "effect/Data"
import * as Effect from "effect/Effect"
import * as FileSystem from "effect/FileSystem"
import * as Path from "effect/Path"
import * as ChildProcess from "effect/process/ChildProcess"
import * as Stream from "effect/Stream"

class GitFailed extends Data.TaggedError("GitFailed")<{ readonly message: string }> {}

/**
 * Git exports these to a hook and to a `git rebase -x` command. With them, Git in another folder works on that
 * repository instead of the folder's own, so `git init` in a temporary folder would rewrite its configuration.
 */
const withoutGitRepository = {
  GIT_DIR: undefined,
  GIT_WORK_TREE: undefined,
  GIT_INDEX_FILE: undefined,
  GIT_COMMON_DIR: undefined
}

/**
 * Runs a program in a folder and collects what it prints and how it ends. Git in that program finds the repository from
 * the folder. The program gets this process's environment with the given variables set over it, and without the ones
 * that are given as `undefined`.
 */
export const run = (folder: string, command: ReadonlyArray<string>, env: Record<string, string | undefined> = {}) =>
  Effect.gen(function* () {
    const [program = "", ...args] = command
    const child = yield* ChildProcess.make(program, args, {
      cwd: folder,
      env: { ...withoutGitRepository, ...env },
      extendEnv: true
    })
    const [stdout, stderr, exitCode] = yield* Effect.all(
      [
        Stream.mkString(Stream.decodeText(child.stdout)),
        Stream.mkString(Stream.decodeText(child.stderr)),
        child.exitCode
      ],
      { concurrency: "unbounded" }
    )
    return { stdout, stderr, exitCode }
  }).pipe(Effect.scoped)

/** Whether a file holds JavaScript or TypeScript. */
export const isCode = (file: string): boolean => /\.[cm]?[jt]sx?$/.test(file)

/**
 * The files of the repository in a folder that Git tracks or would track. The examples in lint/fixtures are left out,
 * because they break the rules on purpose.
 */
export const files = (folder: string) =>
  Effect.gen(function* () {
    const fileSystem = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const git = yield* run(folder, ["git", "ls-files", "-z", "--cached", "--others", "--exclude-standard"])
    if (git.exitCode !== 0) return yield* new GitFailed({ message: `git ls-files failed: ${git.stderr}` })
    const listed = git.stdout.split("\0").filter((file) => file !== "" && !file.startsWith("lint/fixtures/"))
    // Git still lists a file that was deleted and not yet staged.
    return yield* Effect.filter(listed, (file) => fileSystem.exists(path.join(folder, file)))
  })
