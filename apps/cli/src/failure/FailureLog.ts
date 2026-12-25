/**
 * `failures.log` in the data folder, readable by its owner only. It holds the cause of each failure nobody foresaw, which
 * can hold a text or a path, as the database beside it does. It is read on this computer and sent nowhere, and it has no
 * limit of size.
 */
import * as Array from "effect/Array"
import * as Cause from "effect/Cause"
import * as DateTime from "effect/DateTime"
import * as Effect from "effect/Effect"
import * as FileSystem from "effect/FileSystem"
import * as Layer from "effect/Layer"
import * as Option from "effect/Option"
import * as Path from "effect/Path"
import * as Unforeseen from "@/failure/Unforeseen.ts"
import * as DataFolder from "@/settings/DataFolder.ts"
import * as Settings from "@/settings/Settings.ts"

const fileName = "failures.log"

/** Appends an entry: the time, the id of the trace when there is a span, and the cause. */
const write = Effect.fnUntraced(function* (cause: Cause.Cause<unknown>) {
  const home = yield* Settings.home
  yield* DataFolder.make(home)
  const fileSystem = yield* FileSystem.FileSystem
  const path = yield* Path.Path
  const at = yield* DateTime.now
  const span = yield* Effect.option(Effect.currentSpan)
  const title = Array.prepend(
    Option.toArray(Option.map(span, ({ traceId }) => `trace ${traceId}`)),
    DateTime.formatIso(at)
  )
  yield* fileSystem.writeFileString(path.join(home, fileName), `${title.join("  ")}\n${Cause.pretty(cause)}\n\n`, {
    flag: "a",
    mode: 0o600
  })
})

/** The recorder that writes into the data folder. When the file cannot be written, nothing more happens. */
export const layer = Layer.effect(
  Unforeseen.Recorder,
  Effect.gen(function* () {
    const fileSystem = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    return (cause: Cause.Cause<unknown>) =>
      write(cause).pipe(
        Effect.provideService(FileSystem.FileSystem, fileSystem),
        Effect.provideService(Path.Path, path),
        Effect.ignoreCause
      )
  })
)
