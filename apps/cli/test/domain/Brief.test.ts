import * as Vitest from "@effect/vitest"
import { assert, describe, it } from "@effect/vitest"
import * as Option from "effect/Option"
import * as Result from "effect/Result"
import * as Schema from "effect/Schema"
import * as Brief from "../../src/domain/Brief.ts"
import * as Text from "../../src/domain/Text.ts"

const lines = (...all: ReadonlyArray<string>): string => all.join("\n")

const doneWhen = lines("# Done when", "The file opens in a spreadsheet.")

const withGoal = (...goal: ReadonlyArray<string>): string => lines(...goal, "", doneWhen)

const complete = withGoal("# Goal", "Export invoices.")

const accept = (text: string) => Brief.accept(Text.Text.make(text))

const problems = (text: string): ReadonlyArray<Brief.SectionProblem> =>
  Result.match(accept(text), { onSuccess: () => [], onFailure: (refused) => refused.problems })

/** The goal of a brief as it is read from storage, which does not ask whether it would be accepted. */
const goal = (text: string): Option.Option<Text.Text> => Brief.goal(Brief.Brief.make(text))

const line = (text: string): Option.Option<Text.Text> => Option.some(Text.Text.make(text))

const { SectionEmpty, SectionMissing } = Brief.SectionProblem.cases

const goalMissing = [SectionMissing.make({ section: "Goal" })]

const goalEmpty = [SectionEmpty.make({ section: "Goal" })]

const bothMissing = [...goalMissing, SectionMissing.make({ section: "Done when" })]

describe("the sections of a brief", () => {
  it("accepts a brief with both sections and keeps its text", () => {
    assert.deepStrictEqual(accept(complete), Result.succeed(Brief.Brief.make(complete)))
    assert.deepStrictEqual(goal(complete), line("Export invoices."))
  })

  it("names both sections of an empty file", () => {
    assert.deepStrictEqual(problems(""), bothMissing)
    assert.deepStrictEqual(goal(""), Option.none())
  })

  it("compares a name without case and keeps accents in the text", () => {
    const brief = lines("# GOAL", "Exportovat účty za březen.", "# done WHEN", "Částky sedí.")

    assert.deepStrictEqual(problems(brief), [])
    assert.deepStrictEqual(goal(brief), line("Exportovat účty za březen."))
  })

  it("reads Windows line endings", () => {
    const brief = complete.replaceAll("\n", "\r\n")

    assert.deepStrictEqual(accept(brief), Result.succeed(Brief.Brief.make(brief)))
    assert.deepStrictEqual(goal(brief), line("Export invoices."))
  })

  it("skips one byte order mark for the search", () => {
    const brief = `\uFEFF${complete}`

    assert.deepStrictEqual(accept(brief), Result.succeed(Brief.Brief.make(brief)))
    assert.deepStrictEqual(goal(brief), line("Export invoices."))
    assert.deepStrictEqual(problems(`\uFEFF${brief}`), goalMissing)
  })

  it.each([
    ["a fenced code block", lines("```", "# Goal", "Export invoices.", "```")],
    ["an indented code block", lines("    # Goal", "    Export invoices.")],
    ["a quote", lines("> # Goal", "> Export invoices.")],
    ["a list", lines("- # Goal", "  Export invoices.")],
    ["an HTML comment", lines("<!--", "# Goal", "Export invoices.", "-->")]
  ])("finds no heading inside %s", (_, part) => {
    assert.deepStrictEqual(problems(withGoal(part)), goalMissing)
  })

  it("finds setext headings", () => {
    const brief = lines("Goal", "====", "Export invoices.", "", "Done when", "---------", "The file opens.")

    assert.deepStrictEqual(problems(brief), [])
    assert.deepStrictEqual(goal(brief), line("Export invoices."))
  })

  it("leaves closing hashes out of a name", () => {
    assert.deepStrictEqual(problems(withGoal("## Goal ##", "Export invoices.")), [])
  })

  it("finds the sections after front matter", () => {
    const brief = lines("---", "owner: example", "---", "", complete)

    assert.deepStrictEqual(problems(brief), [])
    assert.deepStrictEqual(goal(brief), line("Export invoices."))
  })

  it("loses what follows a fence that is never closed", () => {
    const brief = lines("# Goal", "Export invoices.", "```", "# Done when", "The file opens.")

    assert.deepStrictEqual(problems(brief), [SectionMissing.make({ section: "Done when" })])
  })

  it.each(["## Goal: export invoices", "## Goal (from the customer)", "# Goal:", "# **Goal**"])(
    "takes %s for another heading",
    (heading) => {
      assert.deepStrictEqual(problems(withGoal(heading, "Export invoices.")), goalMissing)
    }
  )

  it.each([
    ["nothing", lines("# Goal")],
    ["blank lines", lines("# Goal", "", "   ", "")],
    ["sub-headings", lines("# Goal", "## Part one", "### Detail")],
    ["HTML comments", lines("# Goal", "<!-- to be written -->", "", "<!--", "later", "-->")],
    ["the shortest HTML comments", lines("# Goal", "<!--> <!--->")],
    ["a comment that is never closed", lines(doneWhen, "# Goal", "<!-- to be written")],
    ["a line underlined with dashes, which is a sub-heading", lines("# Goal", "Export invoices.", "---")],
    ["a list item with only a comment", lines("# Goal", "- <!-- what -->")],
    ["a quote with only a comment", lines("# Goal", "> <!-- todo -->")],
    ["list and quote markers alone", lines("# Goal", "-", "+", "*", "", ">", "", "1.", "2)", "", "> - > <!-- a -->")],
    ["a task box with only a comment", lines("# Goal", "- [ ] <!-- what -->", "- [x]")],
    ["an empty code block", lines("# Goal", "```sh", "```", "~~~", "~~~")],
    ["an empty code block in a list and in a quote", lines("# Goal", "- ```", "  ```", "", "> ~~~", "> ~~~")]
  ])("calls a section with %s empty", (_, part) => {
    assert.deepStrictEqual(problems(withGoal(part)), goalEmpty)
    assert.deepStrictEqual(goal(withGoal(part)), Option.none())
  })

  it("counts text that follows a comment on its line", () => {
    const brief = withGoal("# Goal", "<!-- short --> Export invoices.")

    assert.deepStrictEqual(problems(brief), [])
    assert.deepStrictEqual(goal(brief), line("Export invoices."))
  })

  it("leaves comments out of the goal, except one written as code", () => {
    assert.deepStrictEqual(goal(withGoal("# Goal", "Export invoices. <!-- one sentence -->")), line("Export invoices."))
    assert.deepStrictEqual(
      goal(withGoal("# Goal", "Remove `<!-- draft -->` markers.")),
      line("Remove `<!-- draft -->` markers.")
    )
  })

  it.each([
    ["an unfilled list item", lines("- <!-- what -->", "- Export invoices."), "- Export invoices."],
    ["a code fence", lines("```sh", "bun run export", "```"), "bun run export"],
    ["a code fence in a quote", lines("> ```sh", "> bun run export", "> ```"), "> bun run export"],
    ["a code fence in a list", lines("- ~~~", "  bun run export", "  ~~~"), "bun run export"]
  ])("does not take %s for the goal", (_, part, first) => {
    assert.deepStrictEqual(goal(withGoal("# Goal", part)), line(first))
  })

  it.each(["- [ ] Export.", "-5 degrees", "1.5 times faster", "```inline``` code", "[ ]"])(
    "counts %s as text",
    (text) => {
      assert.deepStrictEqual(goal(withGoal("# Goal", text)), line(text))
    }
  )

  it("counts a line of markers inside a code block, where it is code", () => {
    assert.deepStrictEqual(goal(withGoal("# Goal", "```", "-", "```")), line("-"))
  })

  it("counts a code block that holds only a comment", () => {
    assert.deepStrictEqual(problems(withGoal("# Goal", "```html", "<!-- marker -->", "```")), [])
  })

  it("takes the first line with text under sub-headings as the goal", () => {
    const brief = withGoal("# Goal", "", "## Invoices", "- Export them.", "- Print them.")

    assert.deepStrictEqual(problems(brief), [])
    assert.deepStrictEqual(goal(brief), line("- Export them."))
  })

  it.each([
    ["a heading of the same level", lines("## Goal", "## Notes", "Export invoices.")],
    ["a heading of a higher level", lines("## Goal", "# Notes", "Export invoices.")],
    ["a named section of a deeper level", lines("# Goal", "## Limits", "Export invoices.")]
  ])("ends a section at %s", (_, part) => {
    assert.deepStrictEqual(problems(withGoal(part)), goalEmpty)
  })

  it.each(["Done when", "Owner said", "Read first", "Limits", "Report"])("ends a section at %s", (name) => {
    assert.deepStrictEqual(problems(withGoal("# Goal", `## ${name}`, "Text.")), goalEmpty)
  })

  it("finds no section in a text nested too deeply for the parser, and does not throw", () => {
    const brief = lines(complete, "", `${"> ".repeat(20_000)}deep`)

    assert.deepStrictEqual(problems(brief), bothMissing)
    assert.deepStrictEqual(goal(brief), Option.none())
  })

  it("is content with one of two sections of a name having text", () => {
    const brief = withGoal("# Goal", "# Goal", "Export invoices.")

    assert.deepStrictEqual(problems(brief), [])
    assert.deepStrictEqual(goal(brief), line("Export invoices."))
  })
})

describe("what a brief and its refusal can be", () => {
  it("keeps a brief apart from text that was not accepted", () => {
    Vitest.expectTypeOf<Text.Text>().not.toExtend<Brief.Brief>()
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
