import * as Command from "effect/cli/Command"
import * as Package from "../../package.json"

const nightshift = Command.make("nightshift").pipe(Command.withDescription("Run long AI coding work."))

export const run = Command.run(nightshift, { version: Package.version })
