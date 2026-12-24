#!/usr/bin/env -S bun --no-env-file --config=/dev/null
// Bun reads `.env` and `bunfig.toml` from the folder a program starts in. A brief is often sent from inside a project,
// whose files must not move the port or the data folder or run code, so the line above turns both off.
import * as BunRuntime from "@effect/platform-bun/BunRuntime"
import * as BunServices from "@effect/platform-bun/BunServices"
import * as Effect from "effect/Effect"
import * as Cli from "@/commands/Cli.ts"

Cli.run.pipe(Effect.provide(BunServices.layer), BunRuntime.runMain)
