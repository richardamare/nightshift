#!/usr/bin/env bun
import * as BunRuntime from "@effect/platform-bun/BunRuntime"
import * as BunServices from "@effect/platform-bun/BunServices"
import * as Effect from "effect/Effect"
import * as Cli from "./commands/Cli.ts"

Cli.run.pipe(Effect.provide(BunServices.layer), BunRuntime.runMain)
