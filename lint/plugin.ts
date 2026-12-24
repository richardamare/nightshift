/** The rules of this repository that oxlint does not have. .oxlintrc.json says where each one applies. */
import * as EffectOnly from "./rules/effect-only.ts"
import * as NamespaceImport from "./rules/namespace-import.ts"
import * as SourcePath from "./rules/source-path.ts"

// oxlint loads a plugin from its default export.
export default {
  meta: { name: "nightshift" },
  rules: { "namespace-import": NamespaceImport.rule, "effect-only": EffectOnly.rule, "source-path": SourcePath.rule }
}
