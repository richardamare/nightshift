import * as Command from "effect/cli/Command"
import * as Package from "../../package.json"
import * as Serve from "@/commands/Serve.ts"

const nightshift = Command.make("nightshift").pipe(
  Command.withDescription("Run long AI coding work."),
  Command.withSubcommands([Serve.command])
)

export const run = Command.run(nightshift, { version: Package.version })
