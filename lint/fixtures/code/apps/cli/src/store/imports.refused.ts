import * as Root from "effect" // expect: eslint(no-restricted-imports)
import * as Schema from "effect/Schema" // expect: eslint(no-restricted-imports)
import * as Marked from "marked" // expect: eslint(no-restricted-imports)
import * as DevToolsBarrel from "effect/devtools" // expect: eslint(no-restricted-imports)
import * as DevTools from "effect/devtools/DevToolsClient" // expect: eslint(no-restricted-imports)
import * as Observability from "effect/observability" // expect: eslint(no-restricted-imports)
import * as Otlp from "effect/observability/OtlpTracer" // expect: eslint(no-restricted-imports)

export const used = [Root, Schema, Marked, DevToolsBarrel, DevTools, Observability, Otlp]
