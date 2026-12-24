import * as Vitest from "vitest/config"

export default Vitest.defineConfig({
  // The paths of a tsconfig.json, such as "@/" in apps/cli.
  resolve: { tsconfigPaths: true },
  test: { include: ["apps/*/test/**/*.test.ts", "lint/test/**/*.test.ts"] }
})
