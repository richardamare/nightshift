import * as Commitlint from "@commitlint/types"

const config: Commitlint.UserConfig = {
  extends: ["@commitlint/config-conventional"],
  rules: {
    "scope-enum": [Commitlint.RuleConfigSeverity.Error, "always", ["repo", "ci", "cli", "deps", "deps-dev", "docs"]]
  }
}

export default config
