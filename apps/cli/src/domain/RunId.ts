/** The number of a run, how it is read from what a person typed, and the error for one that no run has. */
import * as Option from "effect/Option"
import * as Result from "effect/Result"
import * as Schema from "@/lib/Schema.ts"

export const RunId = Schema.Int.check(Schema.isGreaterThanOrEqualTo(1)).pipe(Schema.brand("RunId"))

export type RunId = typeof RunId.Type

export class RunNotFound extends Schema.TaggedError<RunNotFound, { readonly brand: unique symbol }>()(
  "RunNotFound",
  {}
) {}

/** A run id is written one way: digits, the first of them not a zero. `01` and `1e0` name no run. */
const spelling = /^[1-9][0-9]*$/

const asRunId = Schema.decodeOption(RunId)

export const parse = (typed: string): Result.Result<RunId, RunNotFound> =>
  Result.fromOption(
    Option.liftPredicate(typed, (text) => spelling.test(text)).pipe(
      Option.flatMap((digits) => asRunId(Number(digits)))
    ),
    () => new RunNotFound()
  )
