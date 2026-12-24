/** Where drizzle-kit reads the table from and writes the migrations to. */
import * as DrizzleKit from "drizzle-kit"

export default DrizzleKit.defineConfig({ dialect: "sqlite", schema: "./src/store/schema.ts", out: "./migrations" })
