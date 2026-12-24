import * as Vitest from "vitest/config"

export default Vitest.defineConfig({
  test: { include: ["apps/*/test/**/*.test.ts", "lint/test/**/*.test.ts"] }
})
