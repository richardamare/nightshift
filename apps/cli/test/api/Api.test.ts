import { assert, describe, it } from "@effect/vitest"
import * as Api from "@/api/Api.ts"

describe("a failure of the store", () => {
  it("is told as a sentence that sends to the log of the server", () => {
    const failed = new Api.StoreFailed()

    assert.strictEqual(failed.sentence, "The server could not read or write its database. Its log says why.")
    assert.strictEqual(failed.message, "")
  })
})
