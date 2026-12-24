import * as Vitest from "@effect/vitest"
import { assert, describe, it } from "@effect/vitest"
import * as Option from "effect/Option"
import * as Result from "effect/Result"
import * as Schema from "@/lib/Schema.ts"
import * as Brief from "@/domain/Brief.ts"

const lines = (...all: ReadonlyArray<string>): string => all.join("\n")

const doneWhen = lines("# Done when", "The file opens in a spreadsheet.")

const withGoal = (...goal: ReadonlyArray<string>): string => lines(...goal, "", doneWhen)

const complete = withGoal("# Goal", "Export invoices.")

const accept = (text: string) => Brief.accept(Schema.Text.make(text))

const problems = (text: string): ReadonlyArray<Brief.SectionProblem> =>
  Result.match(accept(text), { onSuccess: () => [], onFailure: (refused) => refused.problems })

/** The goal of a brief as it is read from storage, which does not ask whether it would be accepted. */
const goal = (text: string): Option.Option<Schema.Text> => Brief.goal(Brief.Brief.make(text))

const line = (text: string): Option.Option<Schema.Text> => Option.some(Schema.Text.make(text))

const { SectionEmpty, SectionMissing } = Brief.SectionProblem.cases

const goalMissing = [SectionMissing.make({ section: "Goal" })]

const goalEmpty = [SectionEmpty.make({ section: "Goal" })]

const bothMissing = [...goalMissing, SectionMissing.make({ section: "Done when" })]

describe("the sections of a brief", () => {
  it.each([
    ["as it is written", complete],
    ["with Windows line endings", complete.replaceAll("\n", "\r\n")],
    ["with a byte order mark", `\uFEFF${complete}`]
  ])("accepts a brief with both sections %s and keeps its text", (_, brief) => {
    assert.deepStrictEqual(accept(brief), Result.succeed(Brief.Brief.make(brief)))
    assert.deepStrictEqual(goal(brief), line("Export invoices."))
  })

  it("names both sections of an empty file", () => {
    assert.deepStrictEqual(problems(""), bothMissing)
    assert.deepStrictEqual(goal(""), Option.none())
  })

  it("tells a section that is missing from one with nothing under it", () => {
    assert.deepStrictEqual(problems(doneWhen), goalMissing)
    assert.deepStrictEqual(problems(withGoal("# Goal")), goalEmpty)
    assert.deepStrictEqual(goal(withGoal("# Goal")), Option.none())
  })

  it.each(["Done when", "Owner said", "Read first", "Limits", "Report"])("ends a section at %s", (name) => {
    assert.deepStrictEqual(problems(withGoal("# Goal", `## ${name}`, "Text.")), goalEmpty)
  })
})

describe("what a brief and its refusal can be", () => {
  it("keeps a brief apart from text that was not accepted", () => {
    Vitest.expectTypeOf<Schema.Text>().not.toExtend<Brief.Brief>()
  })

  it("has problems with the required sections only", () => {
    Vitest.expectTypeOf<Brief.SectionProblem["section"]>().toEqualTypeOf<"Goal" | "Done when">()

    const problem = Schema.decodeUnknownOption(Brief.SectionProblem)
    assert.isTrue(Option.isNone(problem({ _tag: "SectionMissing", section: "Limits" })))
  })

  it("has no refusal without a reason", () => {
    const refusal = Schema.decodeUnknownOption(Brief.BriefIncomplete)

    assert.isTrue(Option.isNone(refusal({ _tag: "BriefIncomplete", problems: [] })))
    assert.isTrue(Option.isSome(refusal({ _tag: "BriefIncomplete", problems: goalEmpty })))
  })
})
