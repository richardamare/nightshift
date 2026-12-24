import { assert, describe, it } from "@effect/vitest"
import * as Api from "@/api/Api.ts"

describe("a failure of the store", () => {
  it("is told as a sentence that sends to what the server printed", () => {
    const failed = new Api.StoreFailed()

    assert.strictEqual(
      failed.message,
      `The server could not read or write its database, so look at what "nightshift serve" printed.`
    )
  })
})
