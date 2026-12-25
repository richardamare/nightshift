import * as DevTools from "effect/devtools/DevToolsClient"
import * as Otlp from "effect/observability/OtlpTracer"
import * as Schema from "@/lib/Schema.ts"

export const used = [DevTools, Otlp, Schema]
